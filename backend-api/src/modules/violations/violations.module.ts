import { Module } from '@nestjs/common';
import { StorageModule } from '../../common/storage/storage.module';
import { ViolationEvidenceService } from './violation-evidence.service';
import { ViolationResolveService } from './violation-resolve.service';
import { ViolationsController } from './violations.controller';
import { ViolationsService } from './violations.service';

@Module({
  imports: [StorageModule],
  controllers: [ViolationsController],
  providers: [
    ViolationsService,
    ViolationEvidenceService,
    ViolationResolveService,
  ],
  exports: [ViolationsService],
})
export class ViolationsModule {}
