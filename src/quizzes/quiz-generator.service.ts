import { AiModelError, AiOutputError, AiService } from '@nestjs/ai';
import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ResilienceTimeoutError } from '@nestjs/resilience';
import {
  buildQuizInstructions,
  buildQuizPrompt,
  maxOutputTokensFor,
} from './quiz.prompt.js';
import {
  generatedQuizSchema,
  type Difficulty,
  type GeneratedQuiz,
} from './quizzes.schemas.js';

/**
 * Tentativas quando a resposta não é um JSON válido para o schema (inclui o
 * conteúdo vazio que o modo JSON da DeepSeek devolve às vezes). Falhas de rede,
 * 429/5xx e timeouts já são repetidas pelo `@nestjs/ai` (`defaults.retry`).
 */
const OUTPUT_ATTEMPTS = 2;

export interface QuizGenerationOptions {
  questionCount: number;
  difficulty: Difficulty;
}

/** Pede o simulado ao modelo de IA e devolve o objeto já validado pelo schema. */
@Injectable()
export class QuizGeneratorService {
  private readonly logger = new Logger(QuizGeneratorService.name);

  constructor(private readonly ai: AiService) {}

  async generate(
    material: string,
    options: QuizGenerationOptions,
  ): Promise<GeneratedQuiz> {
    for (let attempt = 1; ; attempt++) {
      try {
        const { object, usage } = await this.ai.generateObject({
          label: 'quiz',
          schema: generatedQuizSchema,
          schemaName: 'simulado',
          instructions: buildQuizInstructions(
            options.questionCount,
            options.difficulty,
          ),
          prompt: buildQuizPrompt(material),
          maxOutputTokens: maxOutputTokensFor(options.questionCount),
        });
        this.logger.log('Simulado gerado pela IA', {
          attempt,
          questions: object.questions.length,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
        });
        return object;
      } catch (error) {
        if (error instanceof AiOutputError && attempt < OUTPUT_ATTEMPTS) {
          this.logger.warn('Resposta da IA fora do formato; tentando de novo', {
            attempt,
          });
          continue;
        }
        throw this.toHttpError(error);
      }
    }
  }

  /** Erros da IA viram 502/504 com mensagem para o aluno; o resto segue como 500. */
  private toHttpError(error: unknown): unknown {
    if (error instanceof AiOutputError) {
      // Nunca logar `error.text`: é conteúdo derivado do material do aluno.
      this.logger.error('A IA respondeu fora do formato do simulado', {
        answerLength: error.text.length,
      });
      return new BadGatewayException(
        'A IA devolveu o simulado em um formato inválido. Tente novamente.',
      );
    }
    if (error instanceof AiModelError) {
      const cause = error.cause as
        { statusCode?: number; message?: string } | undefined;
      this.logger.error('Falha ao chamar o modelo de IA', {
        attempts: error.attempts.length,
        statusCode: cause?.statusCode,
        cause: cause?.message,
      });
      if (error.cause instanceof ResilienceTimeoutError) {
        return new GatewayTimeoutException(
          'A IA demorou demais para responder. Tente novamente ou envie um material menor.',
        );
      }
      return new BadGatewayException(
        'Não foi possível gerar o simulado agora. Tente novamente em instantes.',
      );
    }
    return error;
  }
}
