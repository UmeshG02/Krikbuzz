import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { RedisModule } from './redis/redis.module';
import { RealtimeModule } from './realtime/realtime.module';
import { OutboxRelayService } from './realtime/outbox-relay.service';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { LeaderboardModule } from './leaderboard/leaderboard.module';
import { UsersModule } from './users/users.module';
import { NotificationsModule } from './notifications/notifications.module';
import { SimulatorModule } from './simulator/simulator.module';
import { MatchesModule } from './matches/matches.module';
import { PredictionsModule } from './predictions/predictions.module';
import { AiModule } from './ai/ai.module';
import { ChatModule } from './chat/chat.module';
import { AdminModule } from './admin/admin.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    DatabaseModule,
    RedisModule,
    RealtimeModule,
    HealthModule,
    AuthModule,
    LeaderboardModule,
    UsersModule,
    NotificationsModule,
    SimulatorModule,
    MatchesModule,
    PredictionsModule,
    AiModule,
    ChatModule,
    AdminModule,
  ],
  providers: [OutboxRelayService],
})
export class AppModule {}
