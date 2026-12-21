import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  calculateEconomy,
  calculateStrikeRate,
  formatOvers,
  type EngineState,
} from '../cricket-engine/cricket-engine';
import { AiProviderService, extractJsonObject } from './ai-provider.service';

/**
 * Generates an exactly-3-highlight grounded summary whenever an innings ends (G2).
 * Uses verified innings stats from PostgreSQL; produces a clearly labeled factual
 * fallback summary if the AI provider is unconfigured or unavailable.
 */
@Injectable()
export class AiSummaryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiSummaryWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiProviderService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.processPending();
    }, 5_000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processPending(): Promise<void> {
    if (this.processing) return;
    this.processing = true;

    try {
      const pending = await this.prisma.inningsSummary.findMany({
        where: { status: 'PENDING', attempts: { lt: 3 } },
        include: {
          innings: {
            include: { battingTeam: true, bowlingTeam: true },
          },
        },
        orderBy: { createdAt: 'asc' },
        take: 2,
      });

      for (const job of pending) {
        const state = job.innings.engineState as EngineState | null;
        if (!state) continue;

        const topBatter = Object.values(state.batterStats).sort((a, b) => b.runs - a.runs)[0];
        const topBowler = Object.values(state.bowlerStats).sort((a, b) => {
          if (b.wickets !== a.wickets) return b.wickets - a.wickets;
          return a.runs - b.runs;
        })[0];
        const bestOver = [...state.overSummaries].sort((a, b) => b.runs - a.runs)[0];

        const verifiedFacts = {
          battingTeam: job.innings.battingTeam.name,
          bowlingTeam: job.innings.bowlingTeam.name,
          totalScore: `${state.runs}/${state.wickets}`,
          overs: formatOvers(state.legalBalls),
          topBatter: topBatter
            ? `${topBatter.name} (${topBatter.runs} off ${topBatter.balls}, SR ${calculateStrikeRate(topBatter.runs, topBatter.balls)})`
            : null,
          topBowler: topBowler
            ? `${topBowler.name} (${topBowler.wickets}/${topBowler.runs} in ${formatOvers(topBowler.legalBalls)} ov, Econ ${calculateEconomy(topBowler.runs, topBowler.legalBalls)})`
            : null,
          mostProductiveOver: bestOver ? `Over ${bestOver.over} (${bestOver.runs} runs)` : null,
          resultText: state.resultText,
        };

        const fallbackHighlights: [string, string, string] = [
          `${job.innings.battingTeam.name} posted ${state.runs}/${state.wickets} in ${formatOvers(state.legalBalls)} overs${state.resultText ? ` — ${state.resultText}` : ''}.`,
          topBatter && topBatter.balls > 0
            ? `Top batter: ${topBatter.name} scored ${topBatter.runs} runs off ${topBatter.balls} balls (SR ${calculateStrikeRate(topBatter.runs, topBatter.balls)}).`
            : `Innings featured ${state.extras} extras in total.`,
          topBowler && topBowler.legalBalls > 0
            ? `Best bowler: ${topBowler.name} returned figures of ${topBowler.wickets}/${topBowler.runs} in ${formatOvers(topBowler.legalBalls)} overs.`
            : bestOver
              ? `Most productive over: Over ${bestOver.over} yielded ${bestOver.runs} runs.`
              : `Completed ${state.overSummaries.length} overs.`,
        ];

        let highlights: [string, string, string] = fallbackHighlights;
        let source: 'ai' | 'fallback' = 'fallback';
        let provider: string | null = 'deterministic_fallback';

        if (this.ai.isConfigured()) {
          try {
            const completion = await this.ai.complete({
              systemPrompt: [
                'Summarize a completed cricket innings in EXACTLY 3 concise highlight bullet strings using ONLY the provided verified facts.',
                'Never invent statistics, shot types, or player names.',
                'Respond ONLY with JSON: {"highlights": [string, string, string]}.',
              ].join(' '),
              userPrompt: JSON.stringify(verifiedFacts),
              jsonMode: true,
              maxTokens: 240,
            });
            const parsed = extractJsonObject<{ highlights?: string[] }>(completion.text);
            if (Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
              highlights = [
                String(parsed.highlights[0]).trim(),
                String(parsed.highlights[1]).trim(),
                String(parsed.highlights[2]).trim(),
              ];
              source = 'ai';
              provider = completion.provider;
            }
          } catch (err) {
            this.logger.warn(
              `AI innings summary fallback used: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }

        const updated = await this.prisma.inningsSummary.update({
          where: { id: job.id },
          data: {
            highlights: highlights as any,
            status: 'READY',
            source,
            provider,
            attempts: { increment: 1 },
          },
        });

        await this.realtime.publishCommittedEvent(job.matchId, {
          type: 'innings_summary',
          matchId: job.matchId,
          summary: {
            id: updated.id,
            matchId: job.matchId,
            innings: job.inningsId,
            displayInnings: (job.innings.displayInnings === 2 ? 2 : 1) as 1 | 2,
            highlights,
            source,
            provider,
            createdAt: updated.createdAt.toISOString(),
          },
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      this.logger.warn(
        `Innings summary worker skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.processing = false;
    }
  }
}
