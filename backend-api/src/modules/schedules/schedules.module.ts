import { Module } from '@nestjs/common';
import { SchedulesController } from './schedules.controller';
import { SchedulesService } from './schedules.service';
import { ScheduleLifecycleService } from './schedule-lifecycle.service';

@Module({
  controllers: [SchedulesController],
  providers: [SchedulesService, ScheduleLifecycleService],
  exports: [SchedulesService, ScheduleLifecycleService],
})
export class SchedulesModule {}
