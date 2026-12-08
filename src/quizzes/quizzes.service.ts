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
import { buildMaterial } from './material.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { toQuizResponse, type QuizResponse } from './quiz.mapper.js';
import type { MaterialPart } from './quiz.prompt.js';
import type { CreateQuiz } from './quizzes.schemas.js';

/**
 * Abaixo disso, por arquivo, não há conteúdo para um simulado (ex.: PDF
 * escaneado, sem texto).
 */
export const MIN_MATERIAL_CHARS = 200;

/** Fluxo do simulado: texto dos arquivos → corte no limite → IA → resposta. */
@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    private readonly documents: DocumentTextService,
    private readonly generator: QuizGeneratorService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** `documents` vem do `MaterialFilesPipe`: ao menos um, dentro do limite. */
  async create(
    documents: readonly SourceDocument[],
    input: CreateQuiz,
  ): Promise<QuizResponse> {
    const startedAt = performance.now();
    const parts: MaterialPart[] = [];
    const types: DocumentType[] = [];
    // Um arquivo por vez: menos memória com PDFs grandes, e o erro cita o
    // primeiro arquivo com problema.
    for (const document of documents) {
      const { type, text } = await this.documents.extract(document);
      if (text.length < MIN_MATERIAL_CHARS) {
        throw new UnprocessableEntityException(
          insufficientTextMessage(type, document.fileName),
        );
      }
      parts.push({ fileName: document.fileName, text });
      types.push(type);
    }

    const { material, truncated } = buildMaterial(
      parts,
      this.config.get('MAX_INPUT_CHARS', { infer: true }),
    );

    const generated = await this.generator.generate(material, input);
    const quiz = toQuizResponse(generated, {
      sourceFileNames: documents.map((document) => document.fileName),
      difficulty: input.difficulty,
      truncated,
      questionCount: input.questionCount,
    });

    // Só metadados: o material, as questões e os nomes dos arquivos nunca vão
    // para o log.
    this.logger.log('Simulado criado', {
      files: documents.length,
      types,
      bytes: documents.reduce(
        (sum, document) => sum + document.content.length,
        0,
      ),
      chars: material.length,
      truncated,
      questions: quiz.questions.length,
      ms: Math.round(performance.now() - startedAt),
    });
    return quiz;
  }
}

function insufficientTextMessage(type: DocumentType, fileName: string): string {
  return type === 'pdf'
    ? `Não encontramos texto suficiente em "${fileName}". Se o PDF for escaneado (imagem), ainda não conseguimos lê-lo: envie um PDF com texto selecionável ou outro formato.`
    : `"${fileName}" tem pouco texto para gerar um simulado. Envie um conteúdo com pelo menos alguns parágrafos.`;
}
