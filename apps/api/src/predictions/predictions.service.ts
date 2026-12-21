import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { T20_OVERS_PER_INNINGS } from '@krikbuzz/config';
import type { PredictionInput } from '@krikbuzz/validation';
import type { PredictionRecord } from '@krikbuzz/shared-types';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class PredictionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Submits a prediction for the upcoming unlocked over inside a DB transaction
   * to prevent races against the simulator locking the over on its first delivery.
   */
  async submitPrediction(
    userId: string,
    matchId: string,
    input: PredictionInput,
  ): Promise<PredictionRecord> {
    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const match = await tx.match.findUnique({
          where: { id: matchId },
          select: { id: true, currentInningsId: true, status: true },
        });
        if (!match) {
          throw new NotFoundException(`Match "${matchId}" not found`);
        }

        const innings = await tx.innings.findFirst({
          where: { matchId, inningsId: input.innings },
        });
        if (!innings || innings.status !== 'live') {
          throw new ConflictException(
            `Predictions are closed for innings ${input.innings}. Current active innings is ${match.currentInningsId}.`,
          );
        }

        if (input.over < 1 || input.over > T20_OVERS_PER_INNINGS) {
          throw new BadRequestException(`Over must be between 1 and ${T20_OVERS_PER_INNINGS}`);
        }

        // Strict atomic lock check: once the first delivery of an over (even illegal) is bowled,
        // currentOverLocked >= input.over and no further predictions are accepted for it.
        if (input.over <= innings.currentOverLocked) {
          throw new ConflictException(
            `Over ${input.over} has already started and predictions are locked.`,
          );
        }

        // Only allow the next eligible upcoming over
        const nextEligibleOver = innings.currentOverLocked + 1;
        if (input.over !== nextEligibleOver) {
          throw new ConflictException(
            `You can only predict the next upcoming over (over ${nextEligibleOver}).`,
          );
        }

        return tx.prediction.create({
          data: {
            userId,
            matchId,
            inningsId: input.innings,
            over: input.over,
            bucket: input.bucket,
            status: 'PENDING',
          },
        });
      });

      return {
        id: created.id,
        userId: created.userId,
        matchId: created.matchId,
        innings: created.inningsId,
        over: created.over,
        bucket: created.bucket as PredictionRecord['bucket'],
        status: created.status,
        points: created.points,
        createdAt: created.createdAt.toISOString(),
        settledAt: created.settledAt?.toISOString() ?? null,
      };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictException(
          `You have already submitted a prediction for innings ${input.innings}, over ${input.over}.`,
        );
      }
      throw err;
    }
  }

  async getUserPredictions(userId: string, matchId: string): Promise<{ predictions: PredictionRecord[] }> {
    const rows = await this.prisma.prediction.findMany({
      where: { userId, matchId },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const overResults =
      rows.length > 0
        ? await this.prisma.overResult.findMany({
            where: {
              matchId,
              OR: rows.map((r) => ({ inningsId: r.inningsId, over: r.over })),
            },
          })
        : [];
    const resultMap = new Map(overResults.map((r) => [`${r.inningsId}:${r.over}`, r]));

    return {
      predictions: rows.map((r) => {
        const res = resultMap.get(`${r.inningsId}:${r.over}`);
        return {
          id: r.id,
          userId: r.userId,
          matchId: r.matchId,
          innings: r.inningsId,
          over: r.over,
          bucket: r.bucket as PredictionRecord['bucket'],
          status: r.status,
          points: r.points,
          actualRuns: res?.totalRuns ?? null,
          actualBucket: (res?.actualBucket as PredictionRecord['actualBucket']) ?? null,
          createdAt: r.createdAt.toISOString(),
          settledAt: r.settledAt?.toISOString() ?? null,
        };
      }),
    };
  }
}
