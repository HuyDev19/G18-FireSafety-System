import { Module } from '@nestjs/common';
import { InspectionsController } from './inspections.controller';
import { InspectionsService } from './inspections.service';
import { InspectionDraftService } from './inspection-draft.service';
import { InspectionSubmitService } from './inspection-submit.service';
import { InspectionApprovalService } from './inspection-approval.service';

@Module({
  controllers: [InspectionsController],
  providers: [
    InspectionsService,
    InspectionDraftService,
    InspectionSubmitService,
    InspectionApprovalService,
  ],
  exports: [
    InspectionsService,
    InspectionDraftService,
    InspectionSubmitService,
    InspectionApprovalService,
  ],
})
export class InspectionsModule {}
