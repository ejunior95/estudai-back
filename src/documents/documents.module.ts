import { Module } from '@nestjs/common';
import { DocumentTextService } from './document-text.service.js';

@Module({
  providers: [DocumentTextService],
  exports: [DocumentTextService],
})
export class DocumentsModule {}
