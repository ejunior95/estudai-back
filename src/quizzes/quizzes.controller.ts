import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { SourceDocument } from '../documents/document-text.service.js';
import { MaterialFilesPipe } from './material-files.pipe.js';
import type { QuizResponse } from './quiz.mapper.js';
import {
  createQuizSchema,
  MAX_FILES,
  type CreateQuiz,
} from './quizzes.schemas.js';
import { QuizzesService } from './quizzes.service.js';
import { UploadErrorsInterceptor } from './upload-errors.interceptor.js';

@Controller('quizzes')
export class QuizzesController {
  constructor(private readonly quizzes: QuizzesService) {}

  /**
   * Gera um simulado a partir do material enviado (multipart: `file`, repetido
   * para até MAX_FILES arquivos, `questionCount` e `difficulty`). Nada é salvo
   * no servidor, por isso 200.
   * Limites do Multer e charset dos nomes: `MulterModule` em `quizzes.module.ts`.
   * Soma dos tamanhos: `MaterialFilesPipe`.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(UploadErrorsInterceptor, FilesInterceptor('file', MAX_FILES))
  create(
    @UploadedFiles(MaterialFilesPipe) documents: SourceDocument[],
    @Body({ schema: createQuizSchema }) body: CreateQuiz,
  ): Promise<QuizResponse> {
    return this.quizzes.create(documents, body);
  }
}
