import { Module } from '@nestjs/common';
import { SimulatorService } from './simulator.service';
import { LeaderboardModule } from '../leaderboard/leaderboard.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [LeaderboardModule, NotificationsModule],
  providers: [SimulatorService],
  exports: [SimulatorService],
})
export class SimulatorModule {}
