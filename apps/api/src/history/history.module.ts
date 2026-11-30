import { Module } from '@nestjs/common';
import { AdminHistoryController, ResidentHistoryController } from './history.controller';
import { HistoryService } from './history.service';

/** Historial. */
@Module({
  controllers: [ResidentHistoryController, AdminHistoryController],
  providers: [HistoryService],
})
export class HistoryModule {}
