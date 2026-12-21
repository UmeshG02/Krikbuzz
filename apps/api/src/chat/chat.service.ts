import {
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CHAT_RATE_LIMIT_MAX, CHAT_RATE_LIMIT_WINDOW_MS } from '@krikbuzz/config';
import type { AuthUser, ChatMessageDto } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { AiModerationService } from '../ai/ai-moderation.service';
import { sanitizePlainText } from '../common/security';

@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly realtime: RealtimeGateway,
    private readonly moderation: AiModerationService,
  ) {}

  async getRecentMessages(matchId: string, limit = 50): Promise<{ messages: ChatMessageDto[] }> {
    const safeLimit = Math.max(1, Math.min(100, limit));
    const rows = await this.prisma.chatMessage.findMany({
      where: { matchId, moderationStatus: 'APPROVED' },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
    });

    return {
      messages: rows.reverse().map((r) => ({
        id: r.id,
        matchId: r.matchId,
        userId: r.userId,
        name: r.user.name,
        text: r.text,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async postMessage(
    matchId: string,
    user: AuthUser,
    rawText: string,
  ): Promise<{ message: ChatMessageDto; id: string; text: string; createdAt: string }> {
    const match = await this.prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new NotFoundException(`Match "${matchId}" not found`);
    }

    // 1. Atomic sliding-window rate limit: 5 messages per 10s per authenticated user per match
    const rl = await this.redis.checkSlidingWindowRateLimit(
      `rl:chat:${matchId}:${user.id}`,
      CHAT_RATE_LIMIT_MAX,
      CHAT_RATE_LIMIT_WINDOW_MS,
    );
    if (!rl.allowed) {
      const retrySec = Math.max(1, Math.ceil(rl.retryAfterMs / 1000));
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          message: `Rate limit exceeded. Maximum ${CHAT_RATE_LIMIT_MAX} messages every 10 seconds.`,
          retryAfterSeconds: retrySec,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const cleanText = sanitizePlainText(rawText);

    // 2. AI Moderation BEFORE persisting or broadcasting (fail-closed on provider outage)
    const modResult = await this.moderation.moderate({
      matchId,
      userId: user.id,
      text: cleanText,
    });

    if (!modResult.allowed) {
      throw new UnprocessableEntityException({
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        error: 'Message Rejected by Moderation',
        category: modResult.category,
        reason: modResult.reason,
        message: `Message blocked (${modResult.category}): ${modResult.reason}`,
      });
    }

    // 3. Persist approved message
    const saved = await this.prisma.chatMessage.create({
      data: {
        matchId,
        userId: user.id,
        text: cleanText,
        moderationStatus: 'APPROVED',
      },
    });

    const dto: ChatMessageDto = {
      id: saved.id,
      matchId: saved.matchId,
      userId: saved.userId,
      name: user.name,
      text: saved.text,
      createdAt: saved.createdAt.toISOString(),
    };

    // 4. Broadcast to match room (across all instances if Redis Pub/Sub is active)
    await this.realtime.publishCommittedEvent(matchId, {
      type: 'chat',
      matchId,
      message: dto,
      timestamp: dto.createdAt,
    });

    return {
      message: dto,
      id: dto.id,
      text: dto.text,
      createdAt: dto.createdAt,
    };
  }
}
