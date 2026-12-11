import { Global, Module } from '@nestjs/common';
import { FacilitiesExcelService } from './facilities-excel.service';
import { FacilitiesController } from './facilities.controller';
import { FacilitiesService } from './facilities.service';
import { RiskService } from './risk.service';

@Global()
@Module({
  controllers: [FacilitiesController],
  providers: [FacilitiesService, FacilitiesExcelService, RiskService],
  exports: [FacilitiesService, FacilitiesExcelService, RiskService],
})
export class FacilitiesModule {}
