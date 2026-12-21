import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Server as HttpServer } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  OUTBOX_REDIS_CHANNEL_PREFIX,
  WS_HEARTBEAT_INTERVAL_MS,
  WS_MAX_BUFFERED_BYTES,
  WS_MAX_REPLAY_BUFFER,
} from '@krikbuzz/config';
import type { BallEvent, WsServerEvent } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';

interface TrackedClient {
  ws: WebSocket;
  matchId: string;
  isAlive: boolean;
  mode: 'replaying' | 'live';
  replayBuffer: WsServerEvent[];
  lastSentSeq: number;
}

/**
 * Native `ws` WebSocket Hub supporting:
 * - Raw JSON frames on `/ws?matchId=demo&since=105` (no Socket.IO framing)
 * - Match-isolated rooms with single-serialization fan-out
 * - Race-condition-free replay/live merge algorithm
 * - Heartbeat ping/pong & bounded backpressure buffers
 * - Redis Pub/Sub cross-instance broadcasting (G1)
 */
@Injectable()
export class RealtimeGateway implements OnModuleDestroy {
  private readonly logger = new Logger(RealtimeGateway.name);
  private wss: WebSocketServer | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private readonly rooms = new Map<string, Set<TrackedClient>>();
  private readonly subscribedMatches = new Set<string>();
  private readonly maxConnections = 2000;
  private totalClients = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  attach(server: HttpServer): void {
    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      maxPayload: 64 * 1024,
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req.url || '/ws');
    });

    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeat();
    }, WS_HEARTBEAT_INTERVAL_MS);

    this.logger.log('Native WebSocket server attached at /ws');
  }

  onModuleDestroy(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss?.close();
  }

  getConnectedCount(matchId?: string): number {
    if (!matchId) return this.totalClients;
    return this.rooms.get(matchId)?.size ?? 0;
  }

  async ensureRedisSubscription(matchId: string): Promise<void> {
    if (this.subscribedMatches.has(matchId)) return;
    this.subscribedMatches.add(matchId);
    const channel = `${OUTBOX_REDIS_CHANNEL_PREFIX}${matchId}`;
    await this.redis.subscribe(channel, (incomingChannel, message) => {
      if (incomingChannel !== channel) return;
      try {
        const event = JSON.parse(message) as WsServerEvent & { matchId?: string };
        this.broadcastLocal(matchId, event);
      } catch (err) {
        this.logger.warn(
          `Failed to parse Redis pub/sub event: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    });
  }

  /**
   * Publishes an already-committed event to Redis Pub/Sub (for cross-instance fan-out)
   * and falls back to local broadcast when Redis is unavailable.
   */
  async publishCommittedEvent(matchId: string, event: WsServerEvent): Promise<boolean> {
    await this.ensureRedisSubscription(matchId);
    if (this.redis.isReady()) {
      const published = await this.redis.publish(`${OUTBOX_REDIS_CHANNEL_PREFIX}${matchId}`, event);
      if (published) return true;
    }
    // Single-instance or Redis outage fallback
    this.broadcastLocal(matchId, event);
    return false;
  }

  broadcastLocal(matchId: string, event: WsServerEvent): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    // Serialize once for all connected clients in the room
    const serialized = JSON.stringify(event);
    const eventSeq = event.type === 'ball' ? event.seq : null;

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.mode === 'replaying') {
        if (client.replayBuffer.length >= WS_MAX_REPLAY_BUFFER) {
          client.ws.close(1013, 'Replay buffer overflow; reconnect with latest seq');
          this.removeClient(client);
          continue;
        }
        client.replayBuffer.push(event);
        continue;
      }

      // Skip already-sent duplicate ball events
      if (eventSeq !== null && eventSeq <= client.lastSentSeq) {
        continue;
      }

      if (client.ws.bufferedAmount > WS_MAX_BUFFERED_BYTES) {
        client.ws.close(1008, 'Slow client backpressure disconnect');
        this.removeClient(client);
        continue;
      }

      client.ws.send(serialized);
      if (eventSeq !== null && eventSeq > client.lastSentSeq) {
        client.lastSentSeq = eventSeq;
      }
    }
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    if (this.totalClients >= this.maxConnections) {
      ws.close(1013, 'Server at connection capacity');
      return;
    }

    const url = new URL(rawUrl, 'http://localhost');
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceParam = url.searchParams.get('since');
    const parsedSince = sinceParam !== null ? Number(sinceParam) : NaN;
    const shouldReplay = Number.isInteger(parsedSince) && parsedSince >= 0;
    const since = shouldReplay ? parsedSince : 0;

    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(matchId)) {
      ws.close(1008, 'Invalid matchId parameter');
      return;
    }

    await this.ensureRedisSubscription(matchId);

    const client: TrackedClient = {
      ws,
      matchId,
      isAlive: true,
      mode: shouldReplay ? 'replaying' : 'live',
      replayBuffer: [],
      lastSentSeq: since,
    };

    this.addClient(client);

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('close', () => {
      this.removeClient(client);
    });

    ws.on('error', () => {
      this.removeClient(client);
    });

    ws.on('message', (data) => {
      // Optional ping JSON message for browsers that cannot send WS ping frames
      try {
        const text = data.toString();
        if (text.length > 256) return;
        const msg = JSON.parse(text) as { type?: string };
        if (msg.type === 'ping' && ws.readyState === WebSocket.OPEN) {
          client.isAlive = true;
          ws.send(JSON.stringify({ type: 'pong', timestamp: new Date().toISOString() }));
        }
      } catch {
        // Ignore malformed client frames safely
      }
    });

    if (shouldReplay) {
      await this.executeRaceSafeReplay(client, since);
    }
  }

  /**
   * Race-condition-free replay:
   * 1. Client is already registered in REPLAYING mode so incoming live frames buffer.
   * 2. Query current persisted highWatermark from PostgreSQL.
   * 3. Send every persisted ball with since < seq <= highWatermark in ascending seq order.
   * 4. Drain buffered live frames: dedupe balls by seq, send only seq > highWatermark in ASC order,
   *    then send any non-ball live events buffered during replay.
   * 5. Switch client to LIVE mode.
   */
  private async executeRaceSafeReplay(client: TrackedClient, since: number): Promise<void> {
    try {
      const match = await this.prisma.match.findUnique({
        where: { id: client.matchId },
        select: { latestSeq: true },
      });
      const highWatermark = match?.latestSeq ?? 0;

      const missedBalls = await this.prisma.ball.findMany({
        where: {
          matchId: client.matchId,
          seq: { gt: since, lte: highWatermark },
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

      if (client.ws.readyState !== WebSocket.OPEN) {
        this.removeClient(client);
        return;
      }

      for (const row of missedBalls) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        const event = this.mapBallRowToEvent(row);
        client.ws.send(JSON.stringify(event));
        client.lastSentSeq = Math.max(client.lastSentSeq, event.seq);
      }

      // Merge & drain buffered live events arrived during DB replay
      const bufferedBalls = new Map<number, BallEvent>();
      const bufferedOther: WsServerEvent[] = [];

      for (const ev of client.replayBuffer) {
        if (ev.type === 'ball') {
          if (ev.seq > client.lastSentSeq) {
            bufferedBalls.set(ev.seq, ev);
          }
        } else {
          bufferedOther.push(ev);
        }
      }
      client.replayBuffer = [];

      const sortedBufferedBalls = Array.from(bufferedBalls.values()).sort((a, b) => a.seq - b.seq);
      for (const ballEv of sortedBufferedBalls) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        client.ws.send(JSON.stringify(ballEv));
        client.lastSentSeq = Math.max(client.lastSentSeq, ballEv.seq);
      }

      for (const other of bufferedOther) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        client.ws.send(JSON.stringify(other));
      }

      client.mode = 'live';

      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(
          JSON.stringify({
            type: 'replay_complete',
            matchId: client.matchId,
            highWatermark: client.lastSentSeq,
            replayedCount: missedBalls.length + sortedBufferedBalls.length,
            timestamp: new Date().toISOString(),
          }),
        );
      }
    } catch (err) {
      this.logger.error(
        `WebSocket replay failed for ${client.matchId} (since=${since}): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(
          JSON.stringify({
            type: 'error',
            code: 'REPLAY_FAILED',
            message: 'Unable to replay missed deliveries. Please reconnect.',
            timestamp: new Date().toISOString(),
          }),
        );
        client.ws.close(1011, 'Replay error');
      }
      this.removeClient(client);
    }
  }

  private mapBallRowToEvent(row: any): BallEvent {
    return {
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
      batter: row.batter?.name || 'Batter',
      bowlerId: row.bowlerId,
      bowler: row.bowler?.name || 'Bowler',
      runs: row.totalRuns,
      batRuns: row.batRuns,
      extras: row.extras,
      extraType: row.extraType,
      isLegal: row.isLegal,
      isWicket: row.isWicket,
      wicketType: row.wicketType,
      dismissedBatter: row.dismissedBatter,
      label: row.label,
      description: row.description,
      scoreboard: row.scoreboardSnapshot,
      commentary: row.commentary
        ? {
            seq: row.commentary.seq,
            text: row.commentary.text || row.commentary.fallbackText,
            fallbackText: row.commentary.fallbackText,
            source: row.commentary.text && row.commentary.status === 'READY' ? 'ai' : 'fallback',
            status: row.commentary.status,
            provider: row.commentary.provider,
            updatedAt: row.commentary.updatedAt.toISOString(),
          }
        : null,
      timestamp: row.createdAt.toISOString(),
    };
  }

  private addClient(client: TrackedClient): void {
    let room = this.rooms.get(client.matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(client.matchId, room);
    }
    room.add(client);
    this.totalClients += 1;
  }

  private removeClient(client: TrackedClient): void {
    const room = this.rooms.get(client.matchId);
    if (!room || !room.has(client)) return;
    room.delete(client);
    this.totalClients = Math.max(0, this.totalClients - 1);
    if (room.size === 0) {
      this.rooms.delete(client.matchId);
    }
  }

  private runHeartbeat(): void {
    for (const room of this.rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          client.ws.terminate();
          this.removeClient(client);
          continue;
        }
        client.isAlive = false;
        if (client.ws.readyState === WebSocket.OPEN) {
          client.ws.ping();
        }
      }
    }
  }
}
