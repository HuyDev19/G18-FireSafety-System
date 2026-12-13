import { Module } from '@nestjs/common';
import { StorageModule } from '../../common/storage/storage.module';
import { IncidentsController } from './incidents.controller';
import { IncidentsService } from './incidents.service';
import { ViolationEvidenceService } from './violation-evidence.service';
import { ViolationResolveService } from './violation-resolve.service';
import { ViolationsController } from './violations.controller';
import { ViolationsService } from './violations.service';

@Module({
  imports: [StorageModule],
  controllers: [ViolationsController, IncidentsController],
  providers: [
    ViolationsService,
    ViolationEvidenceService,
    ViolationResolveService,
    IncidentsService,
  ],
  exports: [ViolationsService, IncidentsService],
})
export class ViolationsModule {}
