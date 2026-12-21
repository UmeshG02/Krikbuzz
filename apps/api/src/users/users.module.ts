import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { LeaderboardModule } from '../leaderboard/leaderboard.module';

@Module({
  imports: [LeaderboardModule],
  controllers: [UsersController],
})
export class UsersModule {}
