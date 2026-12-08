import { z } from 'zod';

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'mixed'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 20;
export const DEFAULT_QUESTIONS = 10;

/** Arquivos por envio, todos no campo `file`. Igual a `MAX_FILES` do front. */
export const MAX_FILES = 5;

/**
 * Campos de texto do formulário multipart de `POST /api/quizzes` (chegam como
 * string). Sem corpo nenhum, vale o padrão (`prefault`), e quem responde é a
 * validação do arquivo, com a mensagem certa.
 */
export const createQuizSchema = z
  .object({
    questionCount: z.coerce
      .number()
      .int()
      .min(
        MIN_QUESTIONS,
        `O simulado deve ter de ${MIN_QUESTIONS} a ${MAX_QUESTIONS} questões.`,
      )
      .max(
        MAX_QUESTIONS,
        `O simulado deve ter de ${MIN_QUESTIONS} a ${MAX_QUESTIONS} questões.`,
      )
      .default(DEFAULT_QUESTIONS),
    difficulty: z
      .enum(
        DIFFICULTIES,
        'Dificuldade inválida: use easy, medium, hard ou mixed.',
      )
      .default('mixed'),
  })
  .prefault({});
export type CreateQuiz = z.infer<typeof createQuizSchema>;

const generatedQuestionSchema = z
  .object({
    statement: z.string().trim().min(1).describe('Enunciado da questão.'),
    options: z
      .array(
        z.object({
          id: z.enum(OPTION_IDS),
          text: z.string().trim().min(1),
        }),
      )
      .length(4)
      .describe('Exatamente 4 alternativas, com os ids A, B, C e D.'),
    correctOptionId: z
      .enum(OPTION_IDS)
      .describe('Id da única alternativa correta.'),
    explanation: z
      .string()
      .trim()
      .min(1)
      .describe('Por que a alternativa correta está certa, sem citar letras.'),
  })
  .refine(
    (question) =>
      new Set(question.options.map((option) => option.id)).size ===
        OPTION_IDS.length &&
      question.options.some((option) => option.id === question.correctOptionId),
    'As alternativas precisam ter os ids A, B, C e D, e a correta deve ser uma delas.',
  );

/**
 * O que a IA deve devolver. O `@nestjs/ai` envia o JSON Schema deste schema ao
 * modelo e valida a resposta com ele (`AiOutputError` quando não bate).
 */
export const generatedQuizSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1)
    .max(150)
    .describe('Título curto do simulado, ex.: "Simulado: Fotossíntese".'),
  questions: z.array(generatedQuestionSchema).min(1).max(MAX_QUESTIONS),
});
export type GeneratedQuiz = z.infer<typeof generatedQuizSchema>;
