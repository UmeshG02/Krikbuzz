import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DEMO_MATCH_ID } from '@krikbuzz/config';
import { Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SimulatorService } from '../simulator/simulator.service';
import { AiProviderService } from '../ai/ai-provider.service';

@ApiTags('admin')
@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@ApiBearerAuth()
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly realtime: RealtimeGateway,
    private readonly simulator: SimulatorService,
    private readonly ai: AiProviderService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Admin-only operational overview of simulator, WS, AI workers, and moderation' })
  async getOverview() {
    const [
      match,
      totalBalls,
      pendingCommentary,
      failedCommentary,
      pendingOutbox,
      totalUsers,
      totalPredictions,
      recentModerations,
    ] = await Promise.all([
      this.prisma.match.findUnique({
        where: { id: DEMO_MATCH_ID },
        select: {
          id: true,
          name: true,
          status: true,
          currentCycle: true,
          currentInningsId: true,
          latestSeq: true,
          resultText: true,
          updatedAt: true,
        },
      }),
      this.prisma.ball.count({ where: { matchId: DEMO_MATCH_ID } }),
      this.prisma.commentary.count({ where: { status: 'PENDING' } }),
      this.prisma.commentary.count({ where: { status: 'FAILED' } }),
      this.prisma.outboxEvent.count({ where: { status: 'PENDING' } }),
      this.prisma.user.count(),
      this.prisma.prediction.count(),
      this.prisma.moderationAudit.findMany({
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
    ]);

    return {
      instanceId: process.env.INSTANCE_ID || 'api-1',
      simulator: this.simulator.getStatus(),
      match,
      metrics: {
        totalBalls,
        connectedClients: this.realtime.getConnectedCount(),
        demoMatchClients: this.realtime.getConnectedCount(DEMO_MATCH_ID),
        pendingCommentary,
        failedCommentary,
        pendingOutbox,
        totalUsers,
        totalPredictions,
        redisReady: this.redis.isReady(),
      },
      aiWorker: this.ai.getHealth(),
      recentModerations: recentModerations.map((m) => ({
        id: m.id,
        matchId: m.matchId,
        category: m.category,
        reason: m.reason,
        allowed: m.allowed,
        provider: m.provider,
        createdAt: m.createdAt.toISOString(),
      })),
      timestamp: new Date().toISOString(),
    };
  }
}
