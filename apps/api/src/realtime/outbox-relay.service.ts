import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import type { WsServerEvent } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import { RealtimeGateway } from './realtime.gateway';

/**
 * Periodically scans unpublished OutboxEvent records and publishes them via
 * RealtimeGateway / Redis Pub/Sub so transient Redis interruptions self-heal.
 */
@Injectable()
export class OutboxRelayService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelayService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.flushPending();
    }, 3_000);
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async flushPending(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const pending = await this.prisma.outboxEvent.findMany({
        where: { status: 'PENDING', attempts: { lt: 10 } },
        orderBy: { createdAt: 'asc' },
        take: 25,
      });

      for (const evt of pending) {
        try {
          const payload = evt.payload as unknown as WsServerEvent;
          await this.realtime.publishCommittedEvent(evt.matchId, payload);
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: { status: 'PUBLISHED', sentAt: new Date(), attempts: { increment: 1 } },
          });
        } catch (err) {
          const attempts = evt.attempts + 1;
          await this.prisma.outboxEvent.update({
            where: { id: evt.id },
            data: {
              attempts,
              status: attempts >= 10 ? 'FAILED' : 'PENDING',
              lastError: err instanceof Error ? err.message : String(err),
            },
          });
        }
      }
    } catch (err) {
      this.logger.warn(
        `Outbox relay pass skipped: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
