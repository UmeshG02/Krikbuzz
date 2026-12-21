import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Mandatory health contract returning { status: "ok" }' })
  getHealth(): { status: string } {
    return { status: 'ok' };
  }

  @Get('details')
  @ApiOperation({ summary: 'Detailed dependency health check for monitoring' })
  async getDetails() {
    let dbStatus = 'ok';
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      dbStatus = 'error';
    }

    return {
      status: dbStatus === 'ok' ? 'ok' : 'degraded',
      instanceId: process.env.INSTANCE_ID || 'api-1',
      uptimeSeconds: Math.floor(process.uptime()),
      database: dbStatus,
      redis: this.redis.isReady() ? 'ok' : 'fallback',
      timestamp: new Date().toISOString(),
    };
  }
}
