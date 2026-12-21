import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  BallEvent,
  InningsScorecard,
  InningsSummaryDto,
  MatchSummary,
  ScoreboardSnapshot,
} from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import {
  calculateEconomy,
  calculateStrikeRate,
  formatOvers,
  type EngineState,
} from '../cricket-engine/cricket-engine';

@Injectable()
export class MatchesService {
  constructor(private readonly prisma: PrismaService) {}

  async listMatches(): Promise<{ matches: MatchSummary[] }> {
    const rows = await this.prisma.match.findMany({
      include: {
        homeTeam: true,
        awayTeam: true,
        innings: {
          orderBy: { inningsId: 'desc' },
          take: 1,
        },
      },
      orderBy: { id: 'asc' },
    });

    const matches: MatchSummary[] = rows.map((m) => {
      const latestInnings = m.innings[0];
      const state = latestInnings?.engineState as EngineState | null;
      const scoreboard: ScoreboardSnapshot | null = latestInnings
        ? this.buildSummaryScoreboard(m, latestInnings, state)
        : null;

      return {
        id: m.id,
        name: m.name,
        status: m.status,
        isSimulated: m.isSimulated,
        latestSeq: m.latestSeq,
        currentCycle: m.currentCycle,
        currentInningsId: m.currentInningsId,
        displayInnings: (latestInnings?.displayInnings === 2 ? 2 : 1) as 1 | 2,
        homeTeam: {
          id: m.homeTeam.id,
          name: m.homeTeam.name,
          shortName: m.homeTeam.shortName,
          color: m.homeTeam.color,
          secondaryColor: m.homeTeam.secondaryColor,
        },
        awayTeam: {
          id: m.awayTeam.id,
          name: m.awayTeam.name,
          shortName: m.awayTeam.shortName,
          color: m.awayTeam.color,
          secondaryColor: m.awayTeam.secondaryColor,
        },
        scoreboard,
        updatedAt: m.updatedAt.toISOString(),
      };
    });

    return { matches };
  }

  async getMatchDetails(matchId: string) {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      include: {
        homeTeam: true,
        awayTeam: true,
        innings: {
          orderBy: { inningsId: 'desc' },
          take: 4,
          include: {
            battingTeam: true,
            bowlingTeam: true,
            summary: true,
          },
        },
      },
    });

    if (!match) {
      throw new NotFoundException(`Match "${matchId}" not found`);
    }

    // Scorecards strictly for the current cycle (or most recent available cycle)
    const cycleInnings = match.innings
      .filter((i) => i.matchCycle === match.currentCycle)
      .sort((a, b) => a.displayInnings - b.displayInnings);

    const scorecards: InningsScorecard[] = cycleInnings.map((inn) => {
      const state = inn.engineState as EngineState | null;
      const batters = state
        ? state.battingOrder
            .map((p) => state.batterStats[p.id])
            .filter((b) => b && (b.balls > 0 || b.isOut || b.id === state.strikerId || b.id === state.nonStrikerId))
            .map((b) => ({
              id: b.id,
              name: b.name,
              runs: b.runs,
              balls: b.balls,
              fours: b.fours,
              sixes: b.sixes,
              strikeRate: calculateStrikeRate(b.runs, b.balls),
              isOut: b.isOut,
              dismissalText: b.dismissalText,
            }))
        : [];

      const bowlers = state
        ? Object.values(state.bowlerStats)
            .filter((bw) => bw.legalBalls > 0 || bw.runs > 0 || bw.id === state.currentBowlerId)
            .map((bw) => ({
              id: bw.id,
              name: bw.name,
              legalBalls: bw.legalBalls,
              overs: formatOvers(bw.legalBalls),
              runs: bw.runs,
              wickets: bw.wickets,
              economy: calculateEconomy(bw.runs, bw.legalBalls),
            }))
        : [];

      return {
        inningsId: inn.inningsId,
        displayInnings: (inn.displayInnings === 2 ? 2 : 1) as 1 | 2,
        matchCycle: inn.matchCycle,
        battingTeam: {
          id: inn.battingTeam.id,
          name: inn.battingTeam.name,
          shortName: inn.battingTeam.shortName,
          color: inn.battingTeam.color,
        },
        bowlingTeam: {
          id: inn.bowlingTeam.id,
          name: inn.bowlingTeam.name,
          shortName: inn.bowlingTeam.shortName,
          color: inn.bowlingTeam.color,
        },
        runs: inn.runs,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        overs: formatOvers(inn.legalBalls),
        extras: inn.extras,
        target: inn.target,
        status: inn.status,
        batters,
        bowlers,
        fallOfWickets: state?.fallOfWickets || [],
        overSummaries: state?.overSummaries || [],
      };
    });

    const summaries: InningsSummaryDto[] = match.innings
      .filter((i) => i.summary && i.summary.status === 'READY' && Array.isArray(i.summary.highlights))
      .map((i) => ({
        id: i.summary!.id,
        matchId,
        innings: i.inningsId,
        displayInnings: (i.displayInnings === 2 ? 2 : 1) as 1 | 2,
        highlights: i.summary!.highlights as [string, string, string],
        source: (i.summary!.source === 'ai' ? 'ai' : 'fallback') as 'ai' | 'fallback',
        provider: i.summary!.provider,
        createdAt: i.summary!.createdAt.toISOString(),
      }));

    const latestInnings = match.innings[0];
    const latestState = latestInnings?.engineState as EngineState | null;
    const scoreboard = latestInnings
      ? this.buildSummaryScoreboard(match, latestInnings, latestState)
      : null;

    return {
      match: {
        id: match.id,
        name: match.name,
        status: match.status,
        isSimulated: match.isSimulated,
        latestSeq: match.latestSeq,
        currentCycle: match.currentCycle,
        currentInningsId: match.currentInningsId,
        displayInnings: (latestInnings?.displayInnings === 2 ? 2 : 1) as 1 | 2,
        winnerShort: match.winnerShort,
        resultText: match.resultText,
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
        scoreboard,
        updatedAt: match.updatedAt.toISOString(),
      },
      scorecards,
      summaries,
    };
  }

  /**
   * Mandatory contract: return EVERY persisted ball with seq > since in ASC order.
   * Never silently truncate or cap historical deliveries.
   */
  async getBallsSince(matchId: string, since: number): Promise<{ balls: BallEvent[] }> {
    const matchExists = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!matchExists) {
      throw new NotFoundException(`Match "${matchId}" not found`);
    }

    const rows = await this.prisma.ball.findMany({
      where: {
        matchId,
        seq: { gt: since },
      },
      include: {
        batter: { select: { name: true } },
        bowler: { select: { name: true } },
        commentary: {
          select: {
            seq: true,
            text: true,
            fallbackText: true,
            status: true,
            provider: true,
            updatedAt: true,
          },
        },
      },
      orderBy: { seq: 'asc' },
    });

    const balls: BallEvent[] = rows.map((row) => ({
      type: 'ball',
      id: row.id,
      matchId: row.matchId,
      seq: row.seq,
      innings: row.inningsId,
      displayInnings: (row.displayInnings === 2 ? 2 : 1) as 1 | 2,
      matchCycle: row.matchCycle,
      over: row.over,
      ballInOver: row.ballInOver,
      batterId: row.batterId,
      batter: row.batter.name,
      bowlerId: row.bowlerId,
      bowler: row.bowler.name,
      runs: row.totalRuns,
      batRuns: row.batRuns,
      extras: row.extras,
      extraType: row.extraType as BallEvent['extraType'],
      isLegal: row.isLegal,
      isWicket: row.isWicket,
      wicketType: row.wicketType as BallEvent['wicketType'],
      dismissedBatter: row.dismissedBatter,
      label: row.label,
      description: row.description,
      scoreboard: row.scoreboardSnapshot as unknown as ScoreboardSnapshot,
      commentary: row.commentary
        ? {
            seq: row.commentary.seq,
            text: row.commentary.text || row.commentary.fallbackText,
            fallbackText: row.commentary.fallbackText,
            source: row.commentary.text && row.commentary.status === 'READY' ? 'ai' : 'fallback',
            status: row.commentary.status as 'PENDING' | 'READY' | 'FAILED',
            provider: row.commentary.provider,
            updatedAt: row.commentary.updatedAt.toISOString(),
          }
        : null,
      timestamp: row.createdAt.toISOString(),
    }));

    return { balls };
  }

  private buildSummaryScoreboard(
    match: { id: string; homeTeam: any; awayTeam: any; currentCycle: number; resultText: string | null; winnerShort: string | null },
    innings: any,
    state: EngineState | null,
  ): ScoreboardSnapshot {
    if (state) {
      const legalBalls = state.legalBalls;
      const remainingBalls = Math.max(0, 120 - legalBalls);
      const runsNeeded = state.target !== null ? Math.max(0, state.target - state.runs) : null;
      const requiredRunRate =
        state.target !== null && remainingBalls > 0
          ? Math.round((((runsNeeded ?? 0) * 6) / remainingBalls) * 100) / 100
          : null;
      const striker = state.batterStats[state.strikerId];
      const nonStriker = state.batterStats[state.nonStrikerId];
      const bowler = state.bowlerStats[state.currentBowlerId];
      const nextOver = state.currentOverLocked + 1;

      return {
        runs: state.runs,
        wickets: state.wickets,
        legalBalls,
        overs: formatOvers(legalBalls),
        runRate: legalBalls > 0 ? Math.round(((state.runs * 6) / legalBalls) * 100) / 100 : 0,
        requiredRunRate,
        target: state.target,
        runsNeeded,
        remainingBalls,
        extras: state.extras,
        extrasBreakdown: state.extrasBreakdown,
        battingTeamId: state.battingTeam.id,
        battingTeam: state.battingTeam.name,
        battingShort: state.battingTeam.shortName,
        battingColor: state.battingTeam.color,
        bowlingTeamId: state.bowlingTeam.id,
        bowlingTeam: state.bowlingTeam.name,
        bowlingShort: state.bowlingTeam.shortName,
        bowlingColor: state.bowlingTeam.color,
        displayInnings: state.displayInnings,
        inningsId: state.inningsId,
        matchCycle: state.matchCycle,
        striker: striker
          ? {
              id: striker.id,
              name: striker.name,
              runs: striker.runs,
              balls: striker.balls,
              fours: striker.fours,
              sixes: striker.sixes,
              strikeRate: calculateStrikeRate(striker.runs, striker.balls),
            }
          : null,
        nonStriker: nonStriker
          ? {
              id: nonStriker.id,
              name: nonStriker.name,
              runs: nonStriker.runs,
              balls: nonStriker.balls,
              fours: nonStriker.fours,
              sixes: nonStriker.sixes,
              strikeRate: calculateStrikeRate(nonStriker.runs, nonStriker.balls),
            }
          : null,
        bowler: bowler
          ? {
              id: bowler.id,
              name: bowler.name,
              legalBalls: bowler.legalBalls,
              overs: formatOvers(bowler.legalBalls),
              runs: bowler.runs,
              wickets: bowler.wickets,
              economy: calculateEconomy(bowler.runs, bowler.legalBalls),
            }
          : null,
        recentBalls: state.recentBalls,
        partnership:
          striker && nonStriker
            ? {
                batterOne: striker.name,
                batterTwo: nonStriker.name,
                runs: state.partnershipRuns,
                balls: state.partnershipBalls,
              }
            : null,
        currentOverLocked: state.currentOverLocked,
        nextPredictableOver: !state.inningsComplete && nextOver <= 20 ? nextOver : null,
        resultText: state.resultText || match.resultText,
        winnerShort: state.winnerShort || match.winnerShort,
      };
    }

    const isHomeBatting = innings.battingTeamId === match.homeTeam.id;
    const batTeam = isHomeBatting ? match.homeTeam : match.awayTeam;
    const bowlTeam = isHomeBatting ? match.awayTeam : match.homeTeam;
    return {
      runs: innings.runs,
      wickets: innings.wickets,
      legalBalls: innings.legalBalls,
      overs: formatOvers(innings.legalBalls),
      runRate: innings.legalBalls > 0 ? Math.round(((innings.runs * 6) / innings.legalBalls) * 100) / 100 : 0,
      requiredRunRate: null,
      target: innings.target,
      runsNeeded: innings.target ? Math.max(0, innings.target - innings.runs) : null,
      remainingBalls: Math.max(0, 120 - innings.legalBalls),
      extras: innings.extras,
      extrasBreakdown: { wides: innings.wides, noBalls: innings.noBalls, byes: innings.byes, legByes: innings.legByes },
      battingTeamId: batTeam.id,
      battingTeam: batTeam.name,
      battingShort: batTeam.shortName,
      battingColor: batTeam.color,
      bowlingTeamId: bowlTeam.id,
      bowlingTeam: bowlTeam.name,
      bowlingShort: bowlTeam.shortName,
      bowlingColor: bowlTeam.color,
      displayInnings: (innings.displayInnings === 2 ? 2 : 1) as 1 | 2,
      inningsId: innings.inningsId,
      matchCycle: innings.matchCycle,
      striker: null,
      nonStriker: null,
      bowler: null,
      recentBalls: [],
      partnership: null,
      currentOverLocked: innings.currentOverLocked,
      nextPredictableOver: innings.currentOverLocked + 1 <= 20 ? innings.currentOverLocked + 1 : null,
      resultText: match.resultText,
      winnerShort: match.winnerShort,
    };
  }
}
