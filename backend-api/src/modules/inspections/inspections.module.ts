import { Module } from '@nestjs/common';
import { InspectionsController } from './inspections.controller';
import { InspectionsService } from './inspections.service';
import { InspectionsListService } from './inspections-list.service';
import { InspectionDraftService } from './inspection-draft.service';
import { InspectionSubmitService } from './inspection-submit.service';
import { InspectionApprovalService } from './inspection-approval.service';

@Module({
  controllers: [InspectionsController],
  providers: [
    InspectionsService,
    InspectionsListService,
    InspectionDraftService,
    InspectionSubmitService,
    InspectionApprovalService,
  ],
  exports: [
    InspectionsService,
    InspectionsListService,
    InspectionDraftService,
    InspectionSubmitService,
    InspectionApprovalService,
  ],
})
export class InspectionsModule {}
