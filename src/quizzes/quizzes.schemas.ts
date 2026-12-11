import { z } from 'zod';
import { MAX_KEY_TERMS } from './key-terms.js';

export const DIFFICULTIES = ['easy', 'medium', 'hard', 'mixed'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const OPTION_IDS = ['A', 'B', 'C', 'D'] as const;
export type OptionId = (typeof OPTION_IDS)[number];

export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 20;
export const DEFAULT_QUESTIONS = 10;

/** Arquivos por envio, todos no campo `file`. Igual a `MAX_FILES` do front. */
export const MAX_FILES = 5;

/** Tamanho do assunto digitado (`POST /api/quizzes/from-topic`). Igual ao do front. */
export const MIN_TOPIC_CHARS = 3;
export const MAX_TOPIC_CHARS = 300;

/**
 * Enunciados de simulados anteriores do mesmo material ou assunto, que a IA
 * não deve repetir ("Gerar outro simulado"). Iguais aos do front.
 */
export const MAX_PREVIOUS_QUESTIONS = 60;
export const MAX_PREVIOUS_QUESTION_CHARS = 300;

const QUESTION_COUNT_MESSAGE = `O simulado deve ter de ${MIN_QUESTIONS} a ${MAX_QUESTIONS} questões.`;
// O pipe de validação põe o nome do campo antes da mensagem.
const PREVIOUS_QUESTIONS_MESSAGE = `Envie até ${MAX_PREVIOUS_QUESTIONS} enunciados, numa lista JSON, cada um com até ${MAX_PREVIOUS_QUESTION_CHARS} caracteres.`;
const TOPIC_MESSAGE = `Escreva o assunto com ${MIN_TOPIC_CHARS} a ${MAX_TOPIC_CHARS} caracteres.`;

const questionCountSchema = z.coerce
  .number()
  .int()
  .min(MIN_QUESTIONS, QUESTION_COUNT_MESSAGE)
  .max(MAX_QUESTIONS, QUESTION_COUNT_MESSAGE)
  .default(DEFAULT_QUESTIONS);

const difficultySchema = z
  .enum(DIFFICULTIES, 'Dificuldade inválida: use easy, medium, hard ou mixed.')
  .default('mixed');

const previousQuestionsSchema = z
  .array(
    z
      .string(PREVIOUS_QUESTIONS_MESSAGE)
      .trim()
      .min(1, PREVIOUS_QUESTIONS_MESSAGE)
      .max(MAX_PREVIOUS_QUESTION_CHARS, PREVIOUS_QUESTIONS_MESSAGE),
    PREVIOUS_QUESTIONS_MESSAGE,
  )
  .max(MAX_PREVIOUS_QUESTIONS, PREVIOUS_QUESTIONS_MESSAGE);

/** No multipart, a lista chega como texto: um JSON de strings. */
const previousQuestionsFieldSchema = z
  .string()
  .transform((value, ctx): unknown => {
    try {
      return JSON.parse(value);
    } catch {
      ctx.addIssue(PREVIOUS_QUESTIONS_MESSAGE);
      return z.NEVER;
    }
  })
  .pipe(previousQuestionsSchema);

/**
 * Campos de texto do formulário multipart de `POST /api/quizzes` (chegam como
 * string). Sem corpo nenhum, vale o padrão (`prefault`), e quem responde é a
 * validação do arquivo, com a mensagem certa.
 */
export const createQuizSchema = z
  .object({
    questionCount: questionCountSchema,
    difficulty: difficultySchema,
    previousQuestions: previousQuestionsFieldSchema.default([]),
  })
  .prefault({});
export type CreateQuiz = z.infer<typeof createQuizSchema>;

/** Corpo JSON de `POST /api/quizzes/from-topic`: um assunto no lugar dos arquivos. */
export const createTopicQuizSchema = z
  .object({
    topic: z
      .string(TOPIC_MESSAGE)
      // Uma linha só: o assunto vira rótulo na tela e vai para o prompt.
      .overwrite((topic) => topic.replace(/\s+/g, ' ').trim())
      .min(MIN_TOPIC_CHARS, TOPIC_MESSAGE)
      .max(MAX_TOPIC_CHARS, TOPIC_MESSAGE),
    questionCount: questionCountSchema,
    difficulty: difficultySchema,
    previousQuestions: previousQuestionsSchema.default([]),
  })
  // Sem corpo, a resposta é a mensagem do assunto, e não um erro de tipo.
  .prefault({ topic: '' });
export type CreateTopicQuiz = z.infer<typeof createTopicQuizSchema>;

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
    hint: z
      .string()
      .trim()
      .min(1)
      .describe(
        'Dica que ajuda a pensar na resposta, sem entregá-la e sem citar letras.',
      ),
    explanation: z
      .string()
      .trim()
      .min(1)
      .describe('Por que a alternativa correta está certa, sem citar letras.'),
    keyTerms: z
      .array(
        z.object({
          term: z
            .string()
            .trim()
            .describe(
              'Palavra ou expressão curta copiada exatamente como está no enunciado.',
            ),
          definition: z
            .string()
            .trim()
            .describe(
              'Explicação do termo em 1 ou 2 frases curtas, sem revelar a resposta e sem citar letras.',
            ),
        }),
      )
      // Um extra: fora do formato, a questão fica sem termos e o simulado não
      // falha. O `.catch` mantém o campo em `required` no JSON Schema que a IA
      // recebe; o `.default([])` o tiraria. Sem min/max nas strings: uma falha
      // apagaria todos os termos da questão, e `selectKeyTerms()` filtra item
      // a item.
      .catch([])
      .describe(
        `De 0 a ${MAX_KEY_TERMS} termos-chave do enunciado, com a explicação de cada um. Lista vazia se não houver.`,
      ),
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
    .describe('Título curto do simulado, ex.: "Fotossíntese".'),
  videoSearchQuery: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .describe('Termos de busca no YouTube para videoaulas sobre o assunto.'),
  questions: z.array(generatedQuestionSchema).min(1).max(MAX_QUESTIONS),
});
export type GeneratedQuiz = z.infer<typeof generatedQuizSchema>;

/**
 * Veredito da IA sobre o assunto digitado, antes de gerar o simulado. Fora de
 * `ok`, a API responde 422 com uma mensagem fixa para cada um.
 */
export const TOPIC_VERDICTS = [
  'ok',
  'unclear',
  'not_a_topic',
  'unsafe',
  'needs_material',
] as const;
export type TopicVerdict = (typeof TOPIC_VERDICTS)[number];

export const topicCheckSchema = z.object({
  verdict: z.enum(TOPIC_VERDICTS).describe('Veredito sobre o texto do aluno.'),
});
