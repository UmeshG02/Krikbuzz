import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { LeaderboardService } from './leaderboard.service';

@ApiTags('leaderboard')
@Controller('matches')
export class LeaderboardController {
  constructor(private readonly leaderboardService: LeaderboardService) {}

  @Get(':id/leaderboard')
  @ApiOperation({ summary: 'Return current prediction leaderboard computed from settled predictions' })
  async getLeaderboard(@Param('id') id: string) {
    return this.leaderboardService.getLeaderboard(id);
  }
}
