import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as webpush from 'web-push';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PushService implements OnModuleInit {
  private readonly logger = new Logger(PushService.name);
  private configured = false;
  private publicKey = '';
  private sentSeqs = new Set<number>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    this.publicKey = this.config.get<string>('VAPID_PUBLIC_KEY', '');
    const privateKey = this.config.get<string>('VAPID_PRIVATE_KEY', '');
    const subject = this.config.get<string>('VAPID_SUBJECT', 'mailto:alerts@krikbuzz.live');

    if (this.publicKey && privateKey) {
      webpush.setVapidDetails(subject, this.publicKey, privateKey);
      this.configured = true;
      this.logger.log('Web Push VAPID configured for wicket notifications');
    } else {
      this.logger.log('Web Push VAPID keys not set; push delivery disabled until configured');
    }
  }

  isConfigured(): boolean {
    return this.configured;
  }

  getPublicKey(): string {
    return this.publicKey;
  }

  async subscribe(input: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    userId?: string;
    anonymousId?: string;
  }) {
    const saved = await this.prisma.pushSubscription.upsert({
      where: { endpoint: input.endpoint },
      update: {
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userId: input.userId ?? null,
        anonymousId: input.anonymousId ?? null,
      },
      create: {
        endpoint: input.endpoint,
        p256dh: input.keys.p256dh,
        auth: input.keys.auth,
        userId: input.userId ?? null,
        anonymousId: input.anonymousId ?? null,
      },
    });
    return { subscribed: true, id: saved.id };
  }

  async unsubscribe(endpoint: string) {
    await this.prisma.pushSubscription.deleteMany({ where: { endpoint } });
    return { subscribed: false };
  }

  async sendWicketNotification(payload: {
    title: string;
    body: string;
    matchId: string;
    seq: number;
  }): Promise<void> {
    if (!this.configured) return;
    if (this.sentSeqs.has(payload.seq)) return;
    this.sentSeqs.add(payload.seq);
    if (this.sentSeqs.size > 1000) {
      const oldest = this.sentSeqs.values().next().value;
      if (oldest !== undefined) this.sentSeqs.delete(oldest);
    }

    try {
      const subs = await this.prisma.pushSubscription.findMany({ take: 500 });
      if (subs.length === 0) return;

      const body = JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: `/match/${payload.matchId}`,
        tag: `wicket-${payload.matchId}-${payload.seq}`,
      });

      await Promise.allSettled(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth },
              },
              body,
              { TTL: 60 },
            );
          } catch (err: any) {
            // Remove expired or unsubscribed endpoints automatically
            if (err?.statusCode === 404 || err?.statusCode === 410) {
              await this.prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
            }
          }
        }),
      );
    } catch (err) {
      this.logger.warn(
        `Push notification dispatch error: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
