import { Module } from '@nestjs/common';
import { AiProviderService } from './ai-provider.service';
import { AiModerationService } from './ai-moderation.service';
import { AiCommentaryWorker } from './ai-commentary.worker';
import { AiSummaryWorker } from './ai-summary.worker';
import { AskMatchService } from './ask-match.service';
import { AiController } from './ai.controller';
import { LeaderboardModule } from '../leaderboard/leaderboard.module';

@Module({
  imports: [LeaderboardModule],
  controllers: [AiController],
  providers: [
    AiProviderService,
    AiModerationService,
    AiCommentaryWorker,
    AiSummaryWorker,
    AskMatchService,
  ],
  exports: [AiProviderService, AiModerationService, AskMatchService],
})
export class AiModule {}
