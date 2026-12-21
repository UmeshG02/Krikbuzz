import { Module } from '@nestjs/common';
import { AdminController } from './admin.controller';
import { SimulatorModule } from '../simulator/simulator.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [SimulatorModule, AiModule],
  controllers: [AdminController],
})
export class AdminModule {}
