import {
  BadRequestException,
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
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { simulateActionSchema, type SimulateActionInput } from '@krikbuzz/validation';
import { Roles } from '../common/decorators';
import { JwtAuthGuard, RolesGuard } from '../auth/guards';
import { ZodValidationPipe } from '../common/zod-validation.pipe';
import { MatchesService } from './matches.service';
import { SimulatorService } from '../simulator/simulator.service';

@ApiTags('matches')
@Controller('matches')
export class MatchesController {
  constructor(
    private readonly matchesService: MatchesService,
    private readonly simulatorService: SimulatorService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List all matches (always includes id="demo")' })
  async listMatches() {
    return this.matchesService.listMatches();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get match details, current scorecards, and innings summaries' })
  async getMatch(@Param('id') id: string) {
    return this.matchesService.getMatchDetails(id);
  }

  @Get(':id/balls')
  @ApiOperation({ summary: 'Return every persisted delivery with seq > since in ASC order' })
  @ApiQuery({ name: 'since', required: false, example: 105 })
  async getBalls(
    @Param('id') id: string,
    @Query('since') sinceRaw?: string,
  ) {
    const parsed = sinceRaw === undefined || sinceRaw === '' ? 0 : Number(sinceRaw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new BadRequestException('Query parameter "since" must be a non-negative integer');
    }
    return this.matchesService.getBallsSince(id, parsed);
  }

  @Post(':id/simulate')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin-only simulation trigger or control' })
  async simulate(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(simulateActionSchema)) body: SimulateActionInput,
  ) {
    const action = body?.action ?? 'step';
    return this.simulatorService.handleAdminAction(id, action);
  }
}
