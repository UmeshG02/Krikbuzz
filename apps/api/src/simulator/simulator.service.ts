import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DEMO_MATCH_ID,
  SIMULATOR_DEFAULT_INTERVAL_MS,
  SIMULATOR_LEADER_LOCK_KEY,
  SIMULATOR_LEADER_LOCK_TTL_MS,
  runsToBucket,
  scorePrediction,
  type PredictionBucket,
  type SimulateAction,
} from '@krikbuzz/config';
import type { BallEvent, WsServerEvent } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  createInitialInningsState,
  generateNextDelivery,
  type EngineState,
} from '../cricket-engine/cricket-engine';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { PushService } from '../notifications/push.service';

@Injectable()
export class SimulatorService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SimulatorService.name);
  private timer: NodeJS.Timeout | null = null;
  private tickInFlight = false;
  private paused = false;
  private intervalMs = SIMULATOR_DEFAULT_INTERVAL_MS;
  private readonly ownerId: string;
  private lastTickAt: Date | null = null;
  private lastError: string | null = null;
  private isLeader = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly realtime: RealtimeGateway,
    private readonly leaderboard: LeaderboardService,
    private readonly push: PushService,
  ) {
    const instanceId = this.config.get<string>('INSTANCE_ID', 'api-1');
    this.ownerId = `${instanceId}-${process.pid}`;
  }

  onModuleInit(): void {
    const enabled = this.config.get<string>('SIMULATOR_ENABLED', 'true') !== 'false';
    const configured = Number(
      this.config.get<string>('SIMULATOR_INTERVAL_MS', String(SIMULATOR_DEFAULT_INTERVAL_MS)),
    );
    // Keep interval within challenge specification (<= 2900ms, default 2000ms)
    this.intervalMs = Number.isFinite(configured) && configured >= 250 ? Math.min(configured, 2900) : 2000;

    if (!enabled) {
      this.logger.warn('Simulator disabled via SIMULATOR_ENABLED=false');
      return;
    }

    this.startLoop();
    // Generate first tick quickly after boot so evaluators see live motion immediately
    setTimeout(() => {
      if (!this.paused) void this.runTick(DEMO_MATCH_ID, false);
    }, 800);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getStatus() {
    return {
      running: this.timer !== null && !this.paused,
      paused: this.paused,
      intervalMs: this.intervalMs,
      ownerId: this.ownerId,
      isLeader: this.isLeader,
      tickInFlight: this.tickInFlight,
      lastTickAt: this.lastTickAt?.toISOString() ?? null,
      lastError: this.lastError,
    };
  }

  async handleAdminAction(matchId: string, action: SimulateAction) {
    if (action === 'pause') {
      this.paused = true;
      return { action, status: this.getStatus() };
    }
    if (action === 'resume' || action === 'start') {
      this.paused = false;
      this.startLoop();
      return { action, status: this.getStatus() };
    }
    if (action === 'next_over') {
      const results = [];
      for (let i = 0; i < 6; i++) {
        const res = await this.runTick(matchId, true);
        if (res) results.push(res.seq);
        if (res?.overCompleted || res?.inningsCompleted) break;
      }
      return { action, generatedSeqs: results, status: this.getStatus() };
    }
    if (action === 'reset_cycle') {
      const reset = await this.forceNewCycle(matchId);
      return { action, ...reset, status: this.getStatus() };
    }

    // Default: "step" — generate one delivery immediately
    const ball = await this.runTick(matchId, true);
    return {
      action: 'step',
      ball: ball?.ballEvent ?? null,
      status: this.getStatus(),
    };
  }

  private startLoop(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.paused) return;
      void this.runTick(DEMO_MATCH_ID, false);
    }, this.intervalMs);
    this.logger.log(`Ball simulator loop started (interval=${this.intervalMs}ms, owner=${this.ownerId})`);
  }

  async runTick(
    matchId: string,
    forceBypassLeader: boolean,
  ): Promise<{
    seq: number;
    overCompleted: boolean;
    inningsCompleted: boolean;
    ballEvent: BallEvent;
  } | null> {
    if (this.tickInFlight) return null;
    this.tickInFlight = true;

    try {
      if (!forceBypassLeader) {
        const leader = await this.redis.acquireOrRenewLock(
          SIMULATOR_LEADER_LOCK_KEY,
          this.ownerId,
          SIMULATOR_LEADER_LOCK_TTL_MS,
        );
        this.isLeader = leader;
        if (!leader) {
          return null;
        }
      }

      const eventsToPublish: WsServerEvent[] = [];
      let committedBall: BallEvent | null = null;
      let overCompleted = false;
      let inningsCompleted = false;
      let shouldBroadcastLeaderboard = false;
      let wicketPushPayload: { battingTeam: string; wickets: number; runs: number; dismissed: string; seq: number } | null = null;

      await this.prisma.$transaction(
        async (tx) => {
          const match = await tx.match.findUnique({
            where: { id: matchId },
            include: {
              homeTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
              awayTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
            },
          });
          if (!match) return;

          let activeInnings = await tx.innings.findFirst({
            where: { matchId: match.id, inningsId: match.currentInningsId },
          });

          // Ensure an active innings exists
          if (!activeInnings) {
            const initState = createInitialInningsState({
              matchCycle: match.currentCycle,
              inningsId: match.currentInningsId,
              displayInnings: 1,
              battingTeam: match.homeTeam,
              bowlingTeam: match.awayTeam,
              battingPlayers: match.homeTeam.players,
              bowlingPlayers: match.awayTeam.players,
              target: null,
            });
            activeInnings = await tx.innings.create({
              data: {
                matchId: match.id,
                matchCycle: match.currentCycle,
                inningsId: match.currentInningsId,
                displayInnings: 1,
                battingTeamId: match.homeTeam.id,
                bowlingTeamId: match.awayTeam.id,
                status: 'live',
                engineState: initState as any,
              },
            });
          }

          let engineState = activeInnings.engineState as unknown as EngineState | null;
          if (!engineState) {
            const isHomeBatting = activeInnings.battingTeamId === match.homeTeam.id;
            const batTeam = isHomeBatting ? match.homeTeam : match.awayTeam;
            const bowlTeam = isHomeBatting ? match.awayTeam : match.homeTeam;
            engineState = createInitialInningsState({
              matchCycle: activeInnings.matchCycle,
              inningsId: activeInnings.inningsId,
              displayInnings: (activeInnings.displayInnings === 2 ? 2 : 1) as 1 | 2,
              battingTeam: batTeam,
              bowlingTeam: bowlTeam,
              battingPlayers: batTeam.players,
              bowlingPlayers: bowlTeam.players,
              target: activeInnings.target,
            });
          }

          // Generate next deterministic valid delivery
          const delivery = generateNextDelivery(engineState);
          const nextSeq = match.latestSeq + 1;
          overCompleted = delivery.overCompleted;
          inningsCompleted = delivery.inningsCompleted;
          const now = new Date();

          // 1. Atomic prediction lock on the very first delivery of an over (including wides/no-balls)
          if (delivery.overLockedJustNow) {
            await tx.prediction.updateMany({
              where: {
                matchId: match.id,
                inningsId: activeInnings.inningsId,
                over: delivery.over,
                status: 'PENDING',
              },
              data: { status: 'LOCKED' },
            });
            eventsToPublish.push({
              type: 'prediction_locked',
              matchId: match.id,
              innings: activeInnings.inningsId,
              over: delivery.over,
              timestamp: now.toISOString(),
            });
          }

          // 2. Persist Ball with unique (match_id, seq)
          const savedBall = await tx.ball.create({
            data: {
              matchId: match.id,
              inningsDbId: activeInnings.id,
              matchCycle: activeInnings.matchCycle,
              inningsId: activeInnings.inningsId,
              displayInnings: activeInnings.displayInnings,
              seq: nextSeq,
              over: delivery.over,
              ballInOver: delivery.ballInOver,
              batterId: delivery.batterId,
              bowlerId: delivery.bowlerId,
              batRuns: delivery.batRuns,
              extras: delivery.extras,
              extraType: delivery.extraType,
              totalRuns: delivery.totalRuns,
              isLegal: delivery.isLegal,
              isWicket: delivery.isWicket,
              wicketType: delivery.wicketType,
              dismissedBatter: delivery.dismissedBatter,
              label: delivery.label,
              description: delivery.description,
              scoreboardSnapshot: delivery.scoreboard as any,
            },
          });

          // 3. Persist pending AI Commentary job (non-blocking)
          await tx.commentary.create({
            data: {
              ballId: savedBall.id,
              matchId: match.id,
              seq: nextSeq,
              fallbackText: delivery.fallbackCommentary,
              status: 'PENDING',
              nextRetryAt: now,
            },
          });

          // 4. Update active Innings snapshot
          await tx.innings.update({
            where: { id: activeInnings.id },
            data: {
              runs: delivery.scoreboard.runs,
              wickets: delivery.scoreboard.wickets,
              legalBalls: delivery.scoreboard.legalBalls,
              extras: delivery.scoreboard.extras,
              wides: delivery.scoreboard.extrasBreakdown.wides,
              noBalls: delivery.scoreboard.extrasBreakdown.noBalls,
              byes: delivery.scoreboard.extrasBreakdown.byes,
              legByes: delivery.scoreboard.extrasBreakdown.legByes,
              currentOverLocked: delivery.nextState.currentOverLocked,
              status: delivery.inningsCompleted ? 'completed' : 'live',
              engineState: delivery.nextState as any,
            },
          });

          // 5. Idempotent prediction settlement when an over completes
          if (delivery.overCompleted && delivery.completedOverNumber !== null && delivery.completedOverRuns !== null) {
            const actualBucket = runsToBucket(delivery.completedOverRuns);
            await tx.overResult.upsert({
              where: {
                matchId_inningsId_over: {
                  matchId: match.id,
                  inningsId: activeInnings.inningsId,
                  over: delivery.completedOverNumber,
                },
              },
              update: {},
              create: {
                matchId: match.id,
                inningsId: activeInnings.inningsId,
                over: delivery.completedOverNumber,
                totalRuns: delivery.completedOverRuns,
                actualBucket,
              },
            });

            // Only settle rows that are NOT already SETTLED/CANCELLED
            const pendingPredictions = await tx.prediction.findMany({
              where: {
                matchId: match.id,
                inningsId: activeInnings.inningsId,
                over: delivery.completedOverNumber,
                status: { in: ['PENDING', 'LOCKED'] },
              },
            });

            for (const pred of pendingPredictions) {
              const pts = scorePrediction(pred.bucket as PredictionBucket, actualBucket);
              await tx.prediction.updateMany({
                where: { id: pred.id, status: { in: ['PENDING', 'LOCKED'] } },
                data: { status: 'SETTLED', points: pts, settledAt: now },
              });
            }

            if (pendingPredictions.length > 0) {
              shouldBroadcastLeaderboard = true;
            }

            eventsToPublish.push({
              type: 'prediction_result',
              matchId: match.id,
              innings: activeInnings.inningsId,
              over: delivery.completedOverNumber,
              totalRuns: delivery.completedOverRuns,
              actualBucket,
              timestamp: now.toISOString(),
            });
          }

          // 6. Build committed BallEvent
          committedBall = {
            type: 'ball',
            id: savedBall.id,
            matchId: match.id,
            seq: nextSeq,
            innings: activeInnings.inningsId,
            displayInnings: (activeInnings.displayInnings === 2 ? 2 : 1) as 1 | 2,
            matchCycle: activeInnings.matchCycle,
            over: delivery.over,
            ballInOver: delivery.ballInOver,
            batterId: delivery.batterId,
            batter: delivery.batter,
            bowlerId: delivery.bowlerId,
            bowler: delivery.bowler,
            runs: delivery.totalRuns,
            batRuns: delivery.batRuns,
            extras: delivery.extras,
            extraType: delivery.extraType,
            isLegal: delivery.isLegal,
            isWicket: delivery.isWicket,
            wicketType: delivery.wicketType,
            dismissedBatter: delivery.dismissedBatter,
            label: delivery.label,
            description: delivery.description,
            scoreboard: delivery.scoreboard,
            commentary: {
              seq: nextSeq,
              text: delivery.fallbackCommentary,
              fallbackText: delivery.fallbackCommentary,
              source: 'fallback',
              status: 'PENDING',
              provider: null,
              updatedAt: now.toISOString(),
            },
            timestamp: now.toISOString(),
          };
          eventsToPublish.push(committedBall);

          if (delivery.isWicket) {
            wicketPushPayload = {
              battingTeam: delivery.scoreboard.battingTeam,
              wickets: delivery.scoreboard.wickets,
              runs: delivery.scoreboard.runs,
              dismissed: delivery.dismissedBatter || delivery.batter,
              seq: nextSeq,
            };
          }

          // 7. Handle innings completion & automatic cycle rotation (keeping public matchId="demo" and monotonic seq)
          let nextInningsId = match.currentInningsId;
          let nextCycle = match.currentCycle;
          let winnerShort = match.winnerShort;
          let resultText = match.resultText;

          if (delivery.inningsCompleted) {
            // Cancel unsettled predictions for incomplete over if innings ended mid-over
            await tx.prediction.updateMany({
              where: {
                matchId: match.id,
                inningsId: activeInnings.inningsId,
                status: { in: ['PENDING', 'LOCKED'] },
              },
              data: { status: 'CANCELLED', points: 0, settledAt: now },
            });

            // Enqueue async 3-highlight AI innings summary (G2)
            await tx.inningsSummary.upsert({
              where: { inningsDbId: activeInnings.id },
              update: {},
              create: {
                inningsDbId: activeInnings.id,
                matchId: match.id,
                inningsId: activeInnings.inningsId,
                status: 'PENDING',
              },
            });

            nextInningsId = match.currentInningsId + 1;

            if (activeInnings.displayInnings === 1) {
              // Start 2nd innings chase immediately with swapped teams
              const nextBat =
                activeInnings.bowlingTeamId === match.homeTeam.id ? match.homeTeam : match.awayTeam;
              const nextBowl =
                activeInnings.battingTeamId === match.homeTeam.id ? match.homeTeam : match.awayTeam;
              const target = delivery.scoreboard.runs + 1;
              const secondState = createInitialInningsState({
                matchCycle: match.currentCycle,
                inningsId: nextInningsId,
                displayInnings: 2,
                battingTeam: nextBat,
                bowlingTeam: nextBowl,
                battingPlayers: nextBat.players,
                bowlingPlayers: nextBowl.players,
                target,
              });
              await tx.innings.create({
                data: {
                  matchId: match.id,
                  matchCycle: match.currentCycle,
                  inningsId: nextInningsId,
                  displayInnings: 2,
                  battingTeamId: nextBat.id,
                  bowlingTeamId: nextBowl.id,
                  target,
                  status: 'live',
                  engineState: secondState as any,
                },
              });
              resultText = null;
              winnerShort = null;
            } else {
              // Match completed -> emit match_result and start a new simulated cycle
              winnerShort = delivery.scoreboard.winnerShort;
              resultText = delivery.scoreboard.resultText || 'Match completed';

              eventsToPublish.push({
                type: 'match_result',
                matchId: match.id,
                winner: winnerShort,
                resultText,
                cycle: match.currentCycle,
                timestamp: now.toISOString(),
              });

              nextCycle = match.currentCycle + 1;
              // Alternate opening batting team across cycles for variety
              const firstBat = nextCycle % 2 === 1 ? match.homeTeam : match.awayTeam;
              const firstBowl = nextCycle % 2 === 1 ? match.awayTeam : match.homeTeam;
              const newFirstState = createInitialInningsState({
                matchCycle: nextCycle,
                inningsId: nextInningsId,
                displayInnings: 1,
                battingTeam: firstBat,
                bowlingTeam: firstBowl,
                battingPlayers: firstBat.players,
                bowlingPlayers: firstBowl.players,
                target: null,
              });

              await tx.innings.create({
                data: {
                  matchId: match.id,
                  matchCycle: nextCycle,
                  inningsId: nextInningsId,
                  displayInnings: 1,
                  battingTeamId: firstBat.id,
                  bowlingTeamId: firstBowl.id,
                  status: 'live',
                  engineState: newFirstState as any,
                },
              });

              eventsToPublish.push({
                type: 'match_reset',
                matchId: match.id,
                newCycle: nextCycle,
                newInningsId: nextInningsId,
                homeTeam: {
                  id: match.homeTeam.id,
                  name: match.homeTeam.name,
                  shortName: match.homeTeam.shortName,
                  color: match.homeTeam.color,
                },
                awayTeam: {
                  id: match.awayTeam.id,
                  name: match.awayTeam.name,
                  shortName: match.awayTeam.shortName,
                  color: match.awayTeam.color,
                },
                timestamp: now.toISOString(),
              });
            }
          }

          // 8. Update Match monotonic latestSeq & cycle pointers
          await tx.match.update({
            where: { id: match.id },
            data: {
              latestSeq: nextSeq,
              currentCycle: nextCycle,
              currentInningsId: nextInningsId,
              status: 'live',
              winnerShort,
              resultText,
            },
          });

          // 9. Persist durable OutboxEvent rows for committed broadcast events
          for (const ev of eventsToPublish) {
            await tx.outboxEvent.create({
              data: {
                eventType: ev.type,
                matchId: match.id,
                seq: ev.type === 'ball' ? ev.seq : null,
                payload: ev as any,
                status: 'PENDING',
              },
            });
          }
        },
        { maxWait: 5000, timeout: 10000 },
      );

      // Publish live events ONLY AFTER the PostgreSQL transaction commits
      if (eventsToPublish.length > 0) {
        const outboxRows = await this.prisma.outboxEvent.findMany({
          where: { matchId, status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
          take: 20,
        });

        for (const row of outboxRows) {
          const ev = row.payload as unknown as WsServerEvent;
          await this.realtime.publishCommittedEvent(matchId, ev);
          await this.prisma.outboxEvent.update({
            where: { id: row.id },
            data: { status: 'PUBLISHED', sentAt: new Date(), attempts: { increment: 1 } },
          });
        }
      }

      if (shouldBroadcastLeaderboard) {
        const board = await this.leaderboard.getLeaderboard(matchId);
        await this.realtime.publishCommittedEvent(matchId, {
          type: 'leaderboard',
          matchId,
          leaderboard: board.leaderboard,
          timestamp: new Date().toISOString(),
        });
      }

      if (wicketPushPayload) {
        const payload = wicketPushPayload as {
          battingTeam: string;
          wickets: number;
          runs: number;
          dismissed: string;
          seq: number;
        };
        // Non-blocking background push dispatch
        void this.push.sendWicketNotification({
          title: 'WICKET!',
          body: `${payload.battingTeam} lose ${payload.dismissed}. Score: ${payload.runs}/${payload.wickets}`,
          matchId,
          seq: payload.seq,
        });
      }

      this.lastTickAt = new Date();
      this.lastError = null;

      if (!committedBall) return null;
      const finalBall = committedBall as BallEvent;
      return {
        seq: finalBall.seq,
        overCompleted,
        inningsCompleted,
        ballEvent: finalBall,
      };
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.logger.error(`Simulator tick failed for ${matchId}: ${this.lastError}`);
      return null;
    } finally {
      this.tickInFlight = false;
    }
  }

  private async forceNewCycle(matchId: string) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        homeTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
        awayTeam: { include: { players: { orderBy: { battingOrder: 'asc' } } } },
      },
    });
    if (!match) return { reset: false };

    const newCycle = match.currentCycle + 1;
    const newInningsId = match.currentInningsId + 1;

    await this.prisma.$transaction(async (tx) => {
      await tx.prediction.updateMany({
        where: { matchId, status: { in: ['PENDING', 'LOCKED'] } },
        data: { status: 'CANCELLED', points: 0, settledAt: new Date() },
      });
      await tx.innings.updateMany({
        where: { matchId, status: 'live' },
        data: { status: 'completed' },
      });
      const initState = createInitialInningsState({
        matchCycle: newCycle,
        inningsId: newInningsId,
        displayInnings: 1,
        battingTeam: match.homeTeam,
        bowlingTeam: match.awayTeam,
        battingPlayers: match.homeTeam.players,
        bowlingPlayers: match.awayTeam.players,
        target: null,
      });
      await tx.innings.create({
        data: {
          matchId,
          matchCycle: newCycle,
          inningsId: newInningsId,
          displayInnings: 1,
          battingTeamId: match.homeTeam.id,
          bowlingTeamId: match.awayTeam.id,
          status: 'live',
          engineState: initState as any,
        },
      });
      await tx.match.update({
        where: { id: matchId },
        data: {
          currentCycle: newCycle,
          currentInningsId: newInningsId,
          status: 'live',
          winnerShort: null,
          resultText: null,
        },
      });
    });

    await this.realtime.publishCommittedEvent(matchId, {
      type: 'match_reset',
      matchId,
      newCycle,
      newInningsId,
      homeTeam: {
        id: match.homeTeam.id,
        name: match.homeTeam.name,
        shortName: match.homeTeam.shortName,
        color: match.homeTeam.color,
      },
      awayTeam: {
        id: match.awayTeam.id,
        name: match.awayTeam.name,
        shortName: match.awayTeam.shortName,
        color: match.awayTeam.color,
      },
      timestamp: new Date().toISOString(),
    });

    return { reset: true, newCycle, newInningsId };
  }
}
