import { Body, Controller, Delete, Get, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { pushSubscriptionSchema, type PushSubscriptionInput } from '@krikbuzz/validation';
import type { AuthUser } from '@krikbuzz/shared-types';
import { OptionalJwtAuthGuard } from '../auth/guards';
import { CurrentUser } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PushService } from './push.service';

@ApiTags('notifications')
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly push: PushService) {}

  @Get('vapid-public-key')
  @ApiOperation({ summary: 'Return public VAPID key for browser push subscriptions' })
  getPublicKey() {
    return {
      enabled: this.push.isConfigured(),
      publicKey: this.push.getPublicKey() || null,
    };
  }

  @Post('subscribe')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({ summary: 'Subscribe browser endpoint to wicket Web Push notifications' })
  async subscribe(
    @Body(new ZodValidationPipe(pushSubscriptionSchema)) body: PushSubscriptionInput,
    @CurrentUser() user?: AuthUser,
  ) {
    return this.push.subscribe({
      endpoint: body.endpoint,
      keys: body.keys,
      userId: user?.id,
      anonymousId: body.anonymousId,
    });
  }

  @Delete('unsubscribe')
  @ApiOperation({ summary: 'Remove push notification subscription' })
  async unsubscribe(@Body() body: { endpoint?: string }) {
    if (!body?.endpoint) return { subscribed: false };
    return this.push.unsubscribe(body.endpoint);
  }
}
