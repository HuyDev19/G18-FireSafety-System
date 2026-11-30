import { Global, Module } from '@nestjs/common';
import { FacilitiesController } from './facilities.controller';
import { FacilitiesService } from './facilities.service';
import { RiskService } from './risk.service';

@Global()
@Module({
  controllers: [FacilitiesController],
  providers: [FacilitiesService, RiskService],
  exports: [FacilitiesService, RiskService],
})
export class FacilitiesModule {}
