import {
  Injectable,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import {
  DocumentTextService,
  type SourceDocument,
} from '../documents/document-text.service.js';
import type { DocumentType } from '../documents/document-type.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { toQuizResponse, type QuizResponse } from './quiz.mapper.js';
import type { CreateQuiz } from './quizzes.schemas.js';

/** Abaixo disso não há conteúdo para um simulado (ex.: PDF escaneado, sem texto). */
export const MIN_MATERIAL_CHARS = 200;

/** Fluxo do simulado: texto do arquivo → corte no limite → IA → resposta. */
@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    private readonly documents: DocumentTextService,
    private readonly generator: QuizGeneratorService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async create(
    document: SourceDocument,
    input: CreateQuiz,
  ): Promise<QuizResponse> {
    const startedAt = performance.now();
    const { type, text } = await this.documents.extract(document);
    if (text.length < MIN_MATERIAL_CHARS) {
      throw new UnprocessableEntityException(insufficientTextMessage(type));
    }

    const maxChars = this.config.get('MAX_INPUT_CHARS', { infer: true });
    const truncated = text.length > maxChars;
    const material = truncated ? truncateText(text, maxChars) : text;

    const generated = await this.generator.generate(material, input);
    const quiz = toQuizResponse(generated, {
      sourceFileName: document.fileName,
      difficulty: input.difficulty,
      truncated,
      questionCount: input.questionCount,
    });

    // Só metadados: o material e as questões nunca vão para o log.
    this.logger.log('Simulado criado', {
      type,
      bytes: document.content.length,
      chars: material.length,
      truncated,
      questions: quiz.questions.length,
      ms: Math.round(performance.now() - startedAt),
    });
    return quiz;
  }
}

function insufficientTextMessage(type: DocumentType): string {
  return type === 'pdf'
    ? 'Não encontramos texto suficiente neste PDF. Se ele for escaneado (imagem), ainda não conseguimos lê-lo: envie um PDF com texto selecionável ou outro formato.'
    : 'O material tem pouco texto para gerar um simulado. Envie um conteúdo com pelo menos alguns parágrafos.';
}

/** Corta em `maxChars`, recuando até a última quebra de linha ou espaço próximo. */
function truncateText(text: string, maxChars: number): string {
  const cut = text.slice(0, maxChars);
  const boundary = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '));
  return (boundary > maxChars * 0.9 ? cut.slice(0, boundary) : cut).trimEnd();
}
