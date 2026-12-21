import {
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { askQuestionSchema, type AskQuestionInput } from '@krikbuzz/validation';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { RedisService } from '../redis/redis.service';
import { AskMatchService } from './ask-match.service';

@ApiTags('ai')
@Controller('matches')
export class AiController {
  constructor(
    private readonly askMatch: AskMatchService,
    private readonly redis: RedisService,
  ) {}

  @Post(':id/ask')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Ask grounded factual questions about the match' })
  async ask(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(askQuestionSchema)) body: AskQuestionInput,
    @Req() req: Request,
  ) {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const rl = await this.redis.checkSlidingWindowRateLimit(`rl:ask:${id}:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      throw new HttpException(
        'Too many match questions. Please wait a few seconds before asking again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    return this.askMatch.answerQuestion(id, body.question);
  }
}
