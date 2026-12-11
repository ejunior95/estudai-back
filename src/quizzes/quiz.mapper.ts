import { randomInt, randomUUID } from 'node:crypto';
import type { Video } from '../videos/youtube-search.service.js';
import {
  selectKeyTerms,
  type DiscardReason,
  type KeyTerm,
} from './key-terms.js';
import {
  OPTION_IDS,
  type Difficulty,
  type GeneratedQuiz,
  type OptionId,
} from './quizzes.schemas.js';

/** Resposta de `POST /api/quizzes`: o contrato com o front (`types/quiz.ts` lá). */
export interface QuizResponse {
  id: string;
  title: string;
  /** O assunto digitado, no simulado por assunto; `null` quando veio de arquivos. */
  topic: string | null;
  /** Nomes dos arquivos enviados, na ordem do envio. Vazio no simulado por assunto. */
  sourceFileNames: string[];
  /**
   * @deprecated Use `sourceFileNames`. Os nomes unidos por ", ", para abas com
   * o front antigo; remover quando elas não existirem mais.
   */
  sourceFileName: string;
  createdAt: string;
  difficulty: Difficulty;
  /** O material passou de MAX_INPUT_CHARS e só o início dos arquivos mais longos foi usado. */
  truncated: boolean;
  /** Termos que a IA sugeriu para buscar vídeos (o front monta o link de busca). */
  videoSearchQuery: string;
  /** De 0 a 4. Vazia sem `YOUTUBE_API_KEY` ou quando a busca falha. */
  videos: Video[];
  questions: QuizQuestion[];
}

export interface QuizQuestion {
  id: number;
  statement: string;
  options: { id: OptionId; text: string }[];
  correctOptionId: OptionId;
  /** Ajuda para pensar na resposta, sem entregá-la. */
  hint: string;
  explanation: string;
  /**
   * De 0 a 3, na ordem do enunciado. Cada `term` aparece em `statement`
   * exatamente assim, como palavra inteira, e nenhum se sobrepõe a outro.
   */
  keyTerms: KeyTerm[];
}

export interface QuizMeta {
  topic: string | null;
  sourceFileNames: string[];
  difficulty: Difficulty;
  truncated: boolean;
  questionCount: number;
  videos: Video[];
  /** Chamado a cada termo-chave descartado, para o log contar os motivos. */
  onKeyTermDiscarded?: (reason: DiscardReason) => void;
}

/** Inteiro aleatório em [0, max). */
export type RandomInt = (max: number) => number;

/**
 * Monta a resposta a partir do que a IA gerou: numera as questões, descarta as
 * que passarem do pedido e embaralha as alternativas, remapeando as letras —
 * modelos tendem a pôr a correta sempre nas mesmas posições.
 */
export function toQuizResponse(
  generated: GeneratedQuiz,
  meta: QuizMeta,
  random: RandomInt = (max) => randomInt(max),
): QuizResponse {
  return {
    id: randomUUID(),
    title: generated.title,
    topic: meta.topic,
    sourceFileNames: meta.sourceFileNames,
    sourceFileName: meta.sourceFileNames.join(', '),
    createdAt: new Date().toISOString(),
    difficulty: meta.difficulty,
    truncated: meta.truncated,
    videoSearchQuery: generated.videoSearchQuery,
    videos: meta.videos,
    questions: generated.questions
      .slice(0, meta.questionCount)
      .map((question, index) => {
        const shuffled = shuffle(question.options, random);
        const correctIndex = shuffled.findIndex(
          (option) => option.id === question.correctOptionId,
        );
        return {
          id: index + 1,
          statement: question.statement,
          options: shuffled.map((option, position) => ({
            id: OPTION_IDS[position],
            text: option.text,
          })),
          correctOptionId: OPTION_IDS[correctIndex],
          hint: question.hint,
          explanation: question.explanation,
          keyTerms: selectKeyTerms(
            question.statement,
            question.keyTerms,
            shuffled[correctIndex].text,
            meta.onKeyTermDiscarded,
          ),
        };
      }),
  };
}

/** Fisher–Yates. */
function shuffle<T>(items: readonly T[], random: RandomInt): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
