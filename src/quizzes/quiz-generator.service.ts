import { AiModelError, AiOutputError, AiService } from '@nestjs/ai';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ResilienceTimeoutError } from '@nestjs/resilience';
import { countKeyTerms } from './key-terms.js';
import {
  buildQuizInstructions,
  buildQuizPrompt,
  buildTopicCheckInstructions,
  buildTopicCheckPrompt,
  buildTopicPrompt,
  maxOutputTokensFor,
  TOPIC_CHECK_MAX_OUTPUT_TOKENS,
} from './quiz.prompt.js';
import {
  generatedQuizSchema,
  topicCheckSchema,
  type Difficulty,
  type GeneratedQuiz,
  type TopicVerdict,
} from './quizzes.schemas.js';

/**
 * Tentativas quando a resposta não é um JSON válido para o schema (inclui o
 * conteúdo vazio que o modo JSON da DeepSeek devolve às vezes). Falhas de rede,
 * 429/5xx e timeouts já são repetidas pelo `@nestjs/ai` (`defaults.retry`).
 */
const OUTPUT_ATTEMPTS = 2;

/** De onde saem as questões: o texto do material ou o assunto digitado. */
export type QuizSource =
  { kind: 'material'; text: string } | { kind: 'topic'; topic: string };

export interface QuizGenerationOptions {
  questionCount: number;
  difficulty: Difficulty;
  /** Enunciados de simulados anteriores do mesmo material ou assunto. */
  previousQuestions: readonly string[];
}

/** Mensagens para o aluno quando a IA erra o formato duas vezes (502) ou demora (504). */
interface CallMessages {
  invalidOutput: string;
  timeout: string;
}

const QUIZ_MESSAGES: Record<QuizSource['kind'], CallMessages> = {
  material: {
    invalidOutput:
      'A IA devolveu o simulado em um formato inválido. Tente novamente.',
    timeout:
      'A IA demorou demais para responder. Tente novamente ou envie um material menor.',
  },
  topic: {
    invalidOutput:
      'A IA devolveu o simulado em um formato inválido. Tente novamente.',
    timeout:
      'A IA demorou demais para responder. Tente novamente ou peça menos questões.',
  },
};

const TOPIC_CHECK_MESSAGES: CallMessages = {
  invalidOutput: 'A IA não conseguiu avaliar o assunto agora. Tente novamente.',
  timeout: 'A IA demorou demais para avaliar o assunto. Tente novamente.',
};

/** Pede o simulado ao modelo de IA e devolve o objeto já validado pelo schema. */
@Injectable()
export class QuizGeneratorService {
  private readonly logger = new Logger(QuizGeneratorService.name);

  constructor(private readonly ai: AiService) {}

  generate(
    source: QuizSource,
    options: QuizGenerationOptions,
  ): Promise<GeneratedQuiz> {
    const instructions = buildQuizInstructions({
      questionCount: options.questionCount,
      difficulty: options.difficulty,
      source: source.kind,
    });
    const prompt =
      source.kind === 'material'
        ? buildQuizPrompt(source.text, options.previousQuestions)
        : buildTopicPrompt(source.topic, options.previousQuestions);

    return this.withAttempts(
      'quiz',
      QUIZ_MESSAGES[source.kind],
      async (attempt) => {
        const { object, usage } = await this.ai.generateObject({
          label: 'quiz',
          schema: generatedQuizSchema,
          schemaName: 'simulado',
          instructions,
          prompt,
          maxOutputTokens: maxOutputTokensFor(options.questionCount),
        });
        this.logger.log('Simulado gerado pela IA', {
          attempt,
          source: source.kind,
          questions: object.questions.length,
          // Quantos termos-chave a IA sugeriu; só o número, nunca o texto.
          keyTerms: countKeyTerms(object.questions),
          previousQuestions: options.previousQuestions.length,
          inputTokens: usage.inputTokens,
          cachedInputTokens: usage.cachedInputTokens,
          outputTokens: usage.outputTokens,
        });
        return object;
      },
    );
  }

  /** Pergunta à IA se o texto digitado serve como assunto de um simulado. */
  checkTopic(topic: string): Promise<TopicVerdict> {
    return this.withAttempts(
      'topic-check',
      TOPIC_CHECK_MESSAGES,
      async (attempt) => {
        const { object, usage } = await this.ai.generateObject({
          label: 'topic-check',
          schema: topicCheckSchema,
          schemaName: 'veredito',
          instructions: buildTopicCheckInstructions(),
          prompt: buildTopicCheckPrompt(topic),
          maxOutputTokens: TOPIC_CHECK_MAX_OUTPUT_TOKENS,
        });
        this.logger.log('Assunto avaliado pela IA', {
          attempt,
          verdict: object.verdict,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        });
        return object.verdict;
      },
    );
  }

  /** Repete a chamada quando a resposta vem fora do schema e traduz os erros. */
  private async withAttempts<T>(
    label: string,
    messages: CallMessages,
    call: (attempt: number) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await call(attempt);
      } catch (error) {
        if (error instanceof AiOutputError && attempt < OUTPUT_ATTEMPTS) {
          this.logger.warn('Resposta da IA fora do formato; tentando de novo', {
            label,
            attempt,
          });
          continue;
        }
        throw this.toHttpError(error, label, messages);
      }
    }
  }

  /** Erros da IA viram 502/504 com mensagem para o aluno; o resto segue como 500. */
  private toHttpError(
    error: unknown,
    label: string,
    messages: CallMessages,
  ): unknown {
    if (error instanceof AiOutputError) {
      // Nunca logar `error.text`: é conteúdo derivado do material do aluno.
      this.logger.error('A IA respondeu fora do formato esperado', {
        label,
        answerLength: error.text.length,
      });
      return new BadGatewayException(messages.invalidOutput);
    }
    if (error instanceof AiModelError) {
      const cause = error.cause as
        { statusCode?: number; message?: string } | undefined;
      this.logger.error('Falha ao chamar o modelo de IA', {
        label,
        attempts: error.attempts.length,
        statusCode: cause?.statusCode,
        cause: cause?.message,
      });
      if (error.cause instanceof ResilienceTimeoutError) {
        return new GatewayTimeoutException(messages.timeout);
      }
      return new BadGatewayException(
        'Não foi possível gerar o simulado agora. Tente novamente em instantes.',
      );
    }
    return error;
  }
}
