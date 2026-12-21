import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { predictionSchema, type PredictionInput } from '@krikbuzz/validation';
import type { AuthUser } from '@krikbuzz/shared-types';
import { JwtAuthGuard } from '../auth/guards';
import { CurrentUser } from '../common/decorators';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { PredictionsService } from './predictions.service';

@ApiTags('predictions')
@Controller('matches')
export class PredictionsController {
  constructor(private readonly predictionsService: PredictionsService) {}

  @Post(':id/predictions')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit an over run prediction (0-5, 6-10, 11+)' })
  async submit(
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(predictionSchema)) body: PredictionInput,
  ) {
    return this.predictionsService.submitPrediction(user.id, id, body);
  }

  @Get(':id/predictions/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get authenticated fan prediction history for this match' })
  async mine(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.predictionsService.getUserPredictions(user.id, id);
  }
}
