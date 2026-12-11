import { Module } from '@nestjs/common';
import {
  EquipmentsController,
  FacilityEquipmentsController,
} from './equipments.controller';
import { EquipmentsService } from './equipments.service';

@Module({
  controllers: [FacilityEquipmentsController, EquipmentsController],
  providers: [EquipmentsService],
  exports: [EquipmentsService],
})
export class EquipmentsModule {}
