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
import { YoutubeSearchService } from '../videos/youtube-search.service.js';
import { countKeyTerms, type DiscardReason } from './key-terms.js';
import { buildMaterial } from './material.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { toQuizResponse, type QuizResponse } from './quiz.mapper.js';
import type { MaterialPart } from './quiz.prompt.js';
import type {
  CreateQuiz,
  CreateTopicQuiz,
  TopicVerdict,
} from './quizzes.schemas.js';

/**
 * Abaixo disso, por arquivo, não há conteúdo para um simulado (ex.: PDF
 * escaneado, sem texto).
 */
export const MIN_MATERIAL_CHARS = 200;

/** 422 do simulado por assunto: uma mensagem fixa por veredito da IA. */
export const TOPIC_REJECTION_MESSAGES: Record<
  Exclude<TopicVerdict, 'ok'>,
  string
> = {
  unclear:
    'Não entendemos o assunto. Escreva um tema de estudo, como "Revolução Francesa" ou "equações do 2º grau".',
  not_a_topic:
    'Isso não parece um assunto de estudo. Escreva só o tema que você quer treinar, como "fotossíntese" ou "Brasil Colônia".',
  unsafe:
    'Não podemos gerar um simulado sobre esse assunto. Escolha outro tema de estudo.',
  needs_material:
    'Esse assunto depende de um material específico. Envie o arquivo (PDF, DOCX, DOC, TXT ou MD) para gerar o simulado a partir dele.',
};

/**
 * Fluxo do simulado: texto dos arquivos (ou o assunto) → IA → vídeos →
 * resposta.
 */
@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    private readonly documents: DocumentTextService,
    private readonly generator: QuizGeneratorService,
    private readonly videos: YoutubeSearchService,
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

    const generated = await this.generator.generate(
      { kind: 'material', text: material },
      input,
    );
    const videos = await this.videos.search(generated.videoSearchQuery);
    const discards = discardCounter();
    const quiz = toQuizResponse(generated, {
      topic: null,
      sourceFileNames: documents.map((document) => document.fileName),
      difficulty: input.difficulty,
      truncated,
      questionCount: input.questionCount,
      videos,
      onKeyTermDiscarded: discards.count,
    });

    // Só metadados: o material, as questões, os termos-chave e os nomes dos
    // arquivos nunca vão para o log.
    this.logger.log('Simulado criado', {
      source: 'material',
      files: documents.length,
      types,
      bytes: documents.reduce(
        (sum, document) => sum + document.content.length,
        0,
      ),
      chars: material.length,
      truncated,
      previousQuestions: input.previousQuestions.length,
      questions: quiz.questions.length,
      // Quantos termos-chave ficaram depois do filtro: comparado ao do log da
      // IA, mostra quantos foram descartados.
      keyTerms: countKeyTerms(quiz.questions),
      keyTermsDiscarded: discards.byReason,
      videos: videos.length,
      ms: Math.round(performance.now() - startedAt),
    });
    return quiz;
  }

  /**
   * Simulado a partir de um assunto digitado. Antes de gerar, a IA confere se
   * o texto serve; se não servir, responde 422 sem gastar com a geração.
   */
  async createFromTopic(input: CreateTopicQuiz): Promise<QuizResponse> {
    const startedAt = performance.now();
    const verdict = await this.generator.checkTopic(input.topic);
    if (verdict !== 'ok') {
      // O assunto é texto do aluno: só o veredito e o tamanho vão para o log.
      this.logger.log('Assunto recusado', {
        verdict,
        chars: input.topic.length,
      });
      throw new UnprocessableEntityException(TOPIC_REJECTION_MESSAGES[verdict]);
    }

    const generated = await this.generator.generate(
      { kind: 'topic', topic: input.topic },
      input,
    );
    const videos = await this.videos.search(generated.videoSearchQuery);
    const discards = discardCounter();
    const quiz = toQuizResponse(generated, {
      topic: input.topic,
      sourceFileNames: [],
      difficulty: input.difficulty,
      truncated: false,
      questionCount: input.questionCount,
      videos,
      onKeyTermDiscarded: discards.count,
    });

    this.logger.log('Simulado criado', {
      source: 'topic',
      chars: input.topic.length,
      previousQuestions: input.previousQuestions.length,
      questions: quiz.questions.length,
      keyTerms: countKeyTerms(quiz.questions),
      keyTermsDiscarded: discards.byReason,
      videos: videos.length,
      ms: Math.round(performance.now() - startedAt),
    });
    return quiz;
  }
}

/** Conta os termos-chave descartados por motivo: só números, para o log. */
function discardCounter() {
  const byReason: Partial<Record<DiscardReason, number>> = {};
  return {
    byReason,
    count: (reason: DiscardReason) => {
      byReason[reason] = (byReason[reason] ?? 0) + 1;
    },
  };
}

function insufficientTextMessage(type: DocumentType, fileName: string): string {
  return type === 'pdf'
    ? `Não encontramos texto suficiente em "${fileName}". Se o PDF for escaneado (imagem), ainda não conseguimos lê-lo: envie um PDF com texto selecionável ou outro formato.`
    : `"${fileName}" tem pouco texto para gerar um simulado. Envie um conteúdo com pelo menos alguns parágrafos.`;
}
