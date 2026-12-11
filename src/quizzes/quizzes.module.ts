import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import type { Env } from '../config/env.schema.js';
import { DocumentsModule } from '../documents/documents.module.js';
import { VideosModule } from '../videos/videos.module.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { QuizzesController } from './quizzes.controller.js';
import { MAX_FILES } from './quizzes.schemas.js';
import { QuizzesService } from './quizzes.service.js';

@Module({
  imports: [
    DocumentsModule,
    VideosModule,
    // Arquivos em memória (sem disco), até MAX_FILES por requisição.
    // MAX_UPLOAD_MB é o total do envio: o Multer corta cada arquivo nesse valor
    // (nenhum passa do total sozinho) e o MaterialFilesPipe confere a soma.
    // Pior caso em memória antes da soma: MAX_FILES × MAX_UPLOAD_MB.
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        limits: {
          fileSize: config.get('MAX_UPLOAD_MB', { infer: true }) * 1024 * 1024,
          files: MAX_FILES,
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
