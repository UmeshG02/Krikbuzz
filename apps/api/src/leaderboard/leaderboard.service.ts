import { Injectable } from '@nestjs/common';
import type { LeaderboardEntry } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class LeaderboardService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Computes the authoritative leaderboard purely from SETTLED predictions
   * persisted in PostgreSQL.
   *
   * Deterministic tie-breaking:
   * 1. points DESC
   * 2. exactPredictions (10 pts) DESC
   * 3. correctPredictions (>0 pts) DESC
   * 4. accuracy DESC
   * 5. earliestSettledAt ASC
   * 6. userId ASC
   */
  async getLeaderboard(matchId: string): Promise<{
    matchId: string;
    updatedAt: string;
    leaderboard: LeaderboardEntry[];
  }> {
    const settled = await this.prisma.prediction.findMany({
      where: {
        matchId,
        status: 'SETTLED',
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    });

    interface Agg {
      userId: string;
      name: string;
      points: number;
      totalPredictions: number;
      exactPredictions: number;
      correctPredictions: number;
      earliestSettledAt: number;
    }

    const map = new Map<string, Agg>();
    for (const pred of settled) {
      const pts = pred.points ?? 0;
      const settledMs = pred.settledAt ? pred.settledAt.getTime() : pred.createdAt.getTime();
      const existing = map.get(pred.userId);
      if (existing) {
        existing.points += pts;
        existing.totalPredictions += 1;
        if (pts === 10) existing.exactPredictions += 1;
        if (pts > 0) existing.correctPredictions += 1;
        if (settledMs < existing.earliestSettledAt) existing.earliestSettledAt = settledMs;
      } else {
        map.set(pred.userId, {
          userId: pred.userId,
          name: pred.user.name,
          points: pts,
          totalPredictions: 1,
          exactPredictions: pts === 10 ? 1 : 0,
          correctPredictions: pts > 0 ? 1 : 0,
          earliestSettledAt: settledMs,
        });
      }
    }

    const sorted = Array.from(map.values())
      .map((row) => ({
        ...row,
        accuracy:
          row.totalPredictions > 0
            ? Math.round((row.correctPredictions / row.totalPredictions) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => {
        if (b.points !== a.points) return b.points - a.points;
        if (b.exactPredictions !== a.exactPredictions) return b.exactPredictions - a.exactPredictions;
        if (b.correctPredictions !== a.correctPredictions)
          return b.correctPredictions - a.correctPredictions;
        if (b.accuracy !== a.accuracy) return b.accuracy - a.accuracy;
        if (a.earliestSettledAt !== b.earliestSettledAt)
          return a.earliestSettledAt - b.earliestSettledAt;
        return a.userId.localeCompare(b.userId);
      });

    const leaderboard: LeaderboardEntry[] = sorted.map((row, idx) => ({
      rank: idx + 1,
      userId: row.userId,
      name: row.name,
      points: row.points,
      totalPredictions: row.totalPredictions,
      exactPredictions: row.exactPredictions,
      correctPredictions: row.correctPredictions,
      accuracy: row.accuracy,
    }));

    return {
      matchId,
      updatedAt: new Date().toISOString(),
      leaderboard,
    };
  }
}
