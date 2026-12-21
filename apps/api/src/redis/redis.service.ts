import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

/**
 * Atomic sliding-window rate limiter implemented in Lua so checks stay exact
 * across multiple API instances sharing the same Redis instance.
 *
 * Returns: [allowed (0|1), currentCount, retryAfterMs]
 */
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)

if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retryAfter = 1000
  if oldest[2] then
    retryAfter = math.max(100, math.ceil(window - (now - tonumber(oldest[2]))))
  end
  return {0, count, retryAfter}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window)
return {1, count + 1, 0}
`;

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterMs: number;
  backend: 'redis' | 'memory';
}

type MessageHandler = (channel: string, message: string) => void;

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client: Redis | null = null;
  private subscriber: Redis | null = null;
  private enabled = false;
  private connected = false;
  private readonly handlers = new Set<MessageHandler>();
  private readonly subscribedChannels = new Set<string>();
  // Bounded in-memory fallback strictly for single-instance dev when Redis is offline
  private readonly memoryWindows = new Map<string, number[]>();

  constructor(private readonly config: ConfigService) {}

  async onModuleInit(): Promise<void> {
    const flag = this.config.get<string>('REDIS_ENABLED', 'true');
    this.enabled = flag !== 'false' && flag !== '0';
    if (!this.enabled) {
      this.logger.warn('Redis disabled by REDIS_ENABLED=false (running in single-instance mode)');
      return;
    }

    const url = this.config.get<string>('REDIS_URL', 'redis://localhost:6379');
    try {
      this.client = new Redis(url, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times) => Math.min(times * 500, 5000),
      });
      this.subscriber = new Redis(url, {
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
        lazyConnect: true,
        retryStrategy: (times) => Math.min(times * 500, 5000),
      });

      this.client.on('ready', () => {
        this.connected = true;
        this.logger.log('Redis command client ready');
      });
      this.client.on('error', (err) => {
        this.connected = false;
        this.logger.warn(`Redis client error: ${err.message}`);
      });

      this.subscriber.on('ready', async () => {
        if (this.subscribedChannels.size > 0 && this.subscriber) {
          try {
            await this.subscriber.subscribe(...Array.from(this.subscribedChannels));
          } catch (err) {
            this.logger.warn(
              `Redis resubscribe failed: ${err instanceof Error ? err.message : String(err)}`,
            );
          }
        }
      });
      this.subscriber.on('message', (channel: string, message: string) => {
        for (const handler of this.handlers) {
          handler(channel, message);
        }
      });
      this.subscriber.on('error', (err) => {
        this.logger.warn(`Redis subscriber error: ${err.message}`);
      });

      await Promise.all([this.client.connect(), this.subscriber.connect()]);
      this.connected = true;
    } catch (err) {
      this.connected = false;
      this.logger.warn(
        `Could not connect to Redis at startup (${err instanceof Error ? err.message : String(err)}). Continuing with fallback until Redis is reachable.`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await Promise.allSettled([this.client?.quit(), this.subscriber?.quit()]);
  }

  isReady(): boolean {
    return this.enabled && this.connected && this.client?.status === 'ready';
  }

  async checkSlidingWindowRateLimit(
    key: string,
    limit: number,
    windowMs: number,
  ): Promise<RateLimitResult> {
    const now = Date.now();
    if (this.isReady() && this.client) {
      try {
        const member = `${now}-${Math.random().toString(36).slice(2, 10)}`;
        const result = (await this.client.eval(
          SLIDING_WINDOW_LUA,
          1,
          key,
          now,
          windowMs,
          limit,
          member,
        )) as [number, number, number];
        return {
          allowed: Number(result[0]) === 1,
          count: Number(result[1]),
          retryAfterMs: Number(result[2]),
          backend: 'redis',
        };
      } catch (err) {
        this.logger.warn(
          `Redis rate limit failed, falling back to memory: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }

    // Memory sliding window fallback
    const cutoff = now - windowMs;
    const timestamps = (this.memoryWindows.get(key) || []).filter((ts) => ts > cutoff);
    if (timestamps.length >= limit) {
      const retryAfterMs = Math.max(100, Math.ceil(windowMs - (now - timestamps[0])));
      this.memoryWindows.set(key, timestamps);
      return { allowed: false, count: timestamps.length, retryAfterMs, backend: 'memory' };
    }
    timestamps.push(now);
    this.memoryWindows.set(key, timestamps);
    if (this.memoryWindows.size > 10_000) {
      const firstKey = this.memoryWindows.keys().next().value;
      if (firstKey) this.memoryWindows.delete(firstKey);
    }
    return { allowed: true, count: timestamps.length, retryAfterMs: 0, backend: 'memory' };
  }

  /**
   * Acquires or renews a short-lived Redis leader lock so only one API instance
   * runs the ball simulator tick at a time.
   */
  async acquireOrRenewLock(key: string, ownerId: string, ttlMs: number): Promise<boolean> {
    if (!this.isReady() || !this.client) {
      // Single-instance fallback when Redis is unavailable or disabled
      return true;
    }
    try {
      const current = await this.client.get(key);
      if (current === ownerId) {
        await this.client.pexpire(key, ttlMs);
        return true;
      }
      const acquired = await this.client.set(key, ownerId, 'PX', ttlMs, 'NX');
      return acquired === 'OK';
    } catch (err) {
      this.logger.warn(
        `Redis leader lock error: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  async publish(channel: string, payload: unknown): Promise<boolean> {
    if (!this.isReady() || !this.client) {
      return false;
    }
    try {
      await this.client.publish(channel, JSON.stringify(payload));
      return true;
    } catch (err) {
      this.logger.warn(
        `Redis publish error on ${channel}: ${err instanceof Error ? err.message : String(err)}`,
      );
      return false;
    }
  }

  async subscribe(channel: string, handler: MessageHandler): Promise<void> {
    this.handlers.add(handler);
    if (!this.enabled || !this.subscriber) return;
    if (!this.subscribedChannels.has(channel)) {
      this.subscribedChannels.add(channel);
      if (this.subscriber.status === 'ready') {
        try {
          await this.subscriber.subscribe(channel);
        } catch (err) {
          this.logger.warn(
            `Redis subscribe failed on ${channel}: ${
              err instanceof Error ? err.message : String(err)
            }`,
          );
        }
      }
    }
  }
}
