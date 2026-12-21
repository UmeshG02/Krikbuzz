import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { chatMessageSchema, type ChatMessageInput } from '@krikbuzz/validation';
import type { AuthUser } from '@krikbuzz/shared-types';
import { JwtAuthGuard } from '../auth/guards';
import { CurrentUser } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { ChatService } from './chat.service';

@ApiTags('chat')
@Controller('matches')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get(':id/chat')
  @ApiOperation({ summary: 'Retrieve recent approved fan chat messages' })
  async getMessages(@Param('id') id: string, @Query('limit') limitRaw?: string) {
    const limit = limitRaw ? Number(limitRaw) : 50;
    return this.chatService.getRecentMessages(id, Number.isFinite(limit) ? limit : 50);
  }

  @Post(':id/chat')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Post a fan chat message (rate-limited 5/10s -> 429, AI moderated -> 422)',
  })
  async postMessage(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(chatMessageSchema)) body: ChatMessageInput,
  ) {
    return this.chatService.postMessage(id, user, body.text);
  }
}
