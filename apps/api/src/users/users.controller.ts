import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '@krikbuzz/shared-types';
import { DEMO_MATCH_ID } from '@krikbuzz/config';
import { CurrentUser } from '../common/decorators';
import { JwtAuthGuard } from '../auth/guards';
import { PrismaService } from '../database/prisma.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';

@ApiTags('users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leaderboard: LeaderboardService,
  ) {}

  @Get('me/profile')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated fan prediction stats, rank, and history' })
  async getProfile(@CurrentUser() user: AuthUser) {
    const [predictions, board] = await Promise.all([
      this.prisma.prediction.findMany({
        where: { userId: user.id, matchId: DEMO_MATCH_ID },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.leaderboard.getLeaderboard(DEMO_MATCH_ID),
    ]);

    const myEntry = board.leaderboard.find((e) => e.userId === user.id) || null;
    const settled = predictions.filter((p) => p.status === 'SETTLED');
    const correct = settled.filter((p) => (p.points ?? 0) > 0).length;
    const exact = settled.filter((p) => p.points === 10).length;
    const points = myEntry?.points ?? settled.reduce((sum, p) => sum + (p.points ?? 0), 0);

    const overKeys = predictions.map((p) => ({ inningsId: p.inningsId, over: p.over }));
    const overResults =
      overKeys.length > 0
        ? await this.prisma.overResult.findMany({
            where: {
              matchId: DEMO_MATCH_ID,
              OR: overKeys.map((k) => ({ inningsId: k.inningsId, over: k.over })),
            },
          })
        : [];
    const resultMap = new Map(overResults.map((r) => [`${r.inningsId}:${r.over}`, r]));

    return {
      user,
      stats: {
        points,
        rank: myEntry?.rank ?? null,
        totalPredictions: predictions.length,
        settledPredictions: settled.length,
        correctPredictions: correct,
        exactPredictions: exact,
        accuracy: settled.length > 0 ? Math.round((correct / settled.length) * 1000) / 10 : 0,
      },
      history: predictions.map((p) => {
        const res = resultMap.get(`${p.inningsId}:${p.over}`);
        return {
          id: p.id,
          matchId: p.matchId,
          innings: p.inningsId,
          over: p.over,
          bucket: p.bucket,
          status: p.status,
          points: p.points,
          actualRuns: res?.totalRuns ?? null,
          actualBucket: res?.actualBucket ?? null,
          createdAt: p.createdAt.toISOString(),
          settledAt: p.settledAt?.toISOString() ?? null,
        };
      }),
    };
  }
}
