import { Module } from '@nestjs/common';
import { StorageModule } from '../../common/storage/storage.module';
import {
  DocumentsController,
  FacilityDocumentsController,
} from './documents.controller';
import { DocumentsService } from './documents.service';

@Module({
  imports: [StorageModule],
  controllers: [FacilityDocumentsController, DocumentsController],
  providers: [DocumentsService],
  exports: [DocumentsService],
})
export class DocumentsModule {}
