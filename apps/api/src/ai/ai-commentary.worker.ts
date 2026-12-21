import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../database/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AiProviderService, extractJsonObject } from './ai-provider.service';

interface BatchedCommentaryResponse {
  items: Array<{ seq: number; text: string }>;
}

/**
 * Asynchronous, non-blocking commentary generator that polls pending rows from
 * PostgreSQL (`commentaries` table), batches up to N balls per AI call to stay
 * within provider quotas, validates output against hallucination guardrails,
 * persists READY rows, and broadcasts `commentary` WebSocket updates.
 */
@Injectable()
export class AiCommentaryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiCommentaryWorker.name);
  private timer: NodeJS.Timeout | null = null;
  private processing = false;
  private readonly batchSize: number;
  private readonly pollMs: number;
  private readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiProviderService,
    private readonly realtime: RealtimeGateway,
    private readonly config: ConfigService,
  ) {
    this.enabled = this.config.get<string>('AI_COMMENTARY_ENABLED', 'true') !== 'false';
    this.batchSize = Math.max(1, Math.min(10, Number(this.config.get('AI_COMMENTARY_BATCH_SIZE', '4')) || 4));
    this.pollMs = Math.max(1500, Number(this.config.get('AI_COMMENTARY_POLL_MS', '3000')) || 3000);
  }

  onModuleInit(): void {
    if (!this.enabled) {
      this.logger.warn('AI commentary worker disabled via AI_COMMENTARY_ENABLED=false');
      return;
    }
    this.timer = setInterval(() => {
      void this.processBatch();
    }, this.pollMs);
    this.logger.log(`AI commentary worker started (batch=${this.batchSize}, poll=${this.pollMs}ms)`);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async processBatch(): Promise<void> {
    if (this.processing || !this.ai.isConfigured()) return;
    this.processing = true;

    try {
      const now = new Date();
      const jobs = await this.prisma.commentary.findMany({
        where: {
          status: 'PENDING',
          attempts: { lt: 4 },
          nextRetryAt: { lte: now },
        },
        include: {
          ball: {
            include: {
              batter: { select: { name: true } },
              bowler: { select: { name: true } },
            },
          },
        },
        orderBy: { seq: 'asc' },
        take: this.batchSize,
      });

      if (jobs.length === 0) return;

      const factsPayload = jobs.map((job) => {
        const snap = job.ball.scoreboardSnapshot as {
          runs?: number;
          wickets?: number;
          overs?: string;
          battingShort?: string;
          target?: number | null;
        };
        return {
          seq: job.seq,
          over: job.ball.over,
          ballInOver: job.ball.ballInOver,
          batter: job.ball.batter.name,
          bowler: job.ball.bowler.name,
          batRuns: job.ball.batRuns,
          extras: job.ball.extras,
          extraType: job.ball.extraType,
          totalRuns: job.ball.totalRuns,
          isWicket: job.ball.isWicket,
          wicketType: job.ball.wicketType,
          scoreAfterBall: `${snap.battingShort || ''} ${snap.runs ?? 0}/${snap.wickets ?? 0} (${snap.overs || '0.0'})`,
          target: snap.target ?? null,
        };
      });

      const completion = await this.ai.complete({
        systemPrompt: [
          'You are a concise cricket commentator for Krikbuzz Live.',
          'Generate ONE short, natural commentary sentence (max 22 words) for each ball in the input array.',
          'STRICT GROUNDING: Use ONLY the verified fields given for each ball.',
          'NEVER invent shot directions (like covers/mid-wicket), pitch/weather, crowd reactions, records, or player names not in the data.',
          'Respond ONLY with valid JSON: {"items":[{"seq":number,"text":string}]}.',
        ].join(' '),
        userPrompt: JSON.stringify({ balls: factsPayload }),
        jsonMode: true,
        maxTokens: 350,
        timeoutMs: 8000,
      });

      const parsed = extractJsonObject<BatchedCommentaryResponse>(completion.text);
      const validMap = new Map<number, string>();
      if (Array.isArray(parsed?.items)) {
        for (const item of parsed.items) {
          if (typeof item?.seq === 'number' && typeof item?.text === 'string') {
            const clean = item.text.replace(/\s+/g, ' ').trim();
            if (clean.length >= 8 && clean.length <= 220) {
              validMap.set(item.seq, clean);
            }
          }
        }
      }

      for (const job of jobs) {
        const text = validMap.get(job.seq);
        if (text) {
          const updated = await this.prisma.commentary.update({
            where: { id: job.id },
            data: {
              text,
              status: 'READY',
              provider: completion.provider,
              attempts: { increment: 1 },
              lastError: null,
            },
          });

          await this.realtime.publishCommittedEvent(job.matchId, {
            type: 'commentary',
            matchId: job.matchId,
            seq: job.seq,
            text,
            source: 'ai',
            provider: completion.provider,
            timestamp: updated.updatedAt.toISOString(),
          });
        } else {
          await this.markRetry(job.id, job.attempts, 'AI response omitted or failed validation for seq');
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Commentary batch failed: ${msg}`);
      // Back off any pending head jobs gracefully
      try {
        const headJobs = await this.prisma.commentary.findMany({
          where: { status: 'PENDING', attempts: { lt: 4 } },
          orderBy: { seq: 'asc' },
          take: this.batchSize,
          select: { id: true, attempts: true },
        });
        for (const j of headJobs) {
          await this.markRetry(j.id, j.attempts, msg);
        }
      } catch {
        // Ignore secondary DB failure
      }
    } finally {
      this.processing = false;
    }
  }

  private async markRetry(id: string, currentAttempts: number, errorMsg: string): Promise<void> {
    const attempts = currentAttempts + 1;
    const backoffMs = Math.min(60_000, 3_000 * Math.pow(2, attempts));
    await this.prisma.commentary.update({
      where: { id },
      data: {
        attempts,
        status: attempts >= 4 ? 'FAILED' : 'PENDING',
        lastError: errorMsg.slice(0, 300),
        nextRetryAt: new Date(Date.now() + backoffMs),
      },
    });
  }
}
