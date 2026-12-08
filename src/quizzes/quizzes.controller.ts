import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  ParseFilePipe,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { QuizResponse } from './quiz.mapper.js';
import { createQuizSchema, type CreateQuiz } from './quizzes.schemas.js';
import { QuizzesService } from './quizzes.service.js';

@Controller('quizzes')
export class QuizzesController {
  constructor(private readonly quizzes: QuizzesService) {}

  /**
   * Gera um simulado a partir do material enviado (multipart: `file`,
   * `questionCount`, `difficulty`). Nada é salvo no servidor, por isso 200.
   * Tamanho máximo e charset dos nomes: `MulterModule` em `quizzes.module.ts`.
   */
  @Post()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  create(
    @UploadedFile(
      new ParseFilePipe({
        exceptionFactory: () =>
          new BadRequestException('Envie um arquivo no campo "file".'),
      }),
    )
    file: Express.Multer.File,
    @Body({ schema: createQuizSchema }) body: CreateQuiz,
  ): Promise<QuizResponse> {
    return this.quizzes.create(
      { fileName: file.originalname, content: file.buffer },
      body,
    );
  }
}
