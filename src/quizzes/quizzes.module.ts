import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { Env } from '../config/env.schema.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { QuizzesController } from './quizzes.controller.js';
import { QuizzesService } from './quizzes.service.js';

@Module({
  imports: [
    DocumentsModule,
    // Arquivo em memória (sem disco), um por requisição; acima do limite: 413.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        limits: {
          fileSize: config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024,
          files: 1,
        },
        // Nomes com acento ("Fotossíntese.pdf") chegam em UTF-8, não latin1.
        defParamCharset: 'utf8',
      }),
    }),
  ],
  controllers: [QuizzesController],
  providers: [QuizzesService, QuizGeneratorService],
})
export class QuizzesModule {}
