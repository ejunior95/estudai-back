/**
 * Termos-chave de uma questão: palavras do enunciado que o aluno pode tocar
 * para ver uma explicação. A IA sugere; `selectKeyTerms()` confere cada
 * sugestão contra o enunciado, para o front destacar o termo sem adivinhar.
 *
 * A regra de "palavra inteira" é a mesma de `estudai-front/lib/key-terms.ts`:
 * mude as duas juntas.
 */

export interface KeyTerm {
  term: string;
  definition: string;
}

/** Termos por questão. */
export const MAX_KEY_TERMS = 3;
export const MIN_KEY_TERM_CHARS = 2;
/**
 * O front mostra o termo num `<button>`, que não quebra linha no meio do
 * texto: um termo longo viraria um bloco inteiro no enunciado.
 */
export const MAX_KEY_TERM_CHARS = 40;
/**
 * O prompt pede até 200 caracteres. Acima de 300, o termo é descartado junto:
 * cortar a explicação a deixaria pela metade.
 */
export const MAX_KEY_TERM_DEFINITION_CHARS = 300;

/**
 * Letras, marcas (acentos soltos), números, `_` e hífen. Com o hífen,
 * `inflamatório` não é palavra inteira em `anti-inflamatório`. Igual ao
 * `WORD_CHAR` do front.
 */
const WORD_CHAR = String.raw`[\p{L}\p{M}\p{N}_-]`;
const EDGE_PUNCTUATION = /^[\s"'“”‘’«».,;:!?]+|[\s"'“”‘’«».,;:!?]+$/gu;
const LEADING_ARTICLE = /^(?:o|a|os|as|um|uma|uns|umas)\s+/iu;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
/**
 * Abaixo disso, a resposta (um "a" solto, um número) casaria em quase
 * qualquer explicação, e a conferência só descartaria termos à toa.
 */
const MIN_LEAK_CHECK_CHARS = 3;

/** Por que uma sugestão da IA foi descartada (só a contagem vai para o log). */
export type DiscardReason =
  'size' | 'leak' | 'notInStatement' | 'overlap' | 'overLimit';

interface ChosenTerm extends KeyTerm {
  start: number;
  end: number;
}

/**
 * Fica com os termos que o front consegue destacar. Percorre na ordem da IA,
 * que é a prioridade, e descarta o termo quando:
 *
 * - o termo ou a explicação estão fora dos limites;
 * - a explicação cita a alternativa correta, o que entregaria a resposta;
 * - o termo não aparece no enunciado como palavra inteira (inclui os que só
 *   aparecem nas alternativas);
 * - a primeira ocorrência se sobrepõe à de um termo já escolhido, o que
 *   também elimina os repetidos.
 *
 * Devolve até `MAX_KEY_TERMS`, na ordem do enunciado, com `term` igual ao
 * trecho exato dele (a grafia do enunciado, não a da IA).
 */
export function selectKeyTerms(
  statement: string,
  candidates: readonly KeyTerm[],
  correctAnswer: string,
  onDiscard: (reason: DiscardReason) => void = () => undefined,
): KeyTerm[] {
  const answer = correctAnswer
    .replace(EDGE_PUNCTUATION, '')
    .replace(LEADING_ARTICLE, '');
  const checkLeak = answer.length >= MIN_LEAK_CHECK_CHARS;
  const chosen: ChosenTerm[] = [];

  for (const [index, candidate] of candidates.entries()) {
    if (chosen.length === MAX_KEY_TERMS) {
      for (let rest = index; rest < candidates.length; rest++) {
        onDiscard('overLimit');
      }
      break;
    }
    const term = candidate.term.replace(EDGE_PUNCTUATION, '');
    const definition = candidate.definition.replace(/\s+/g, ' ').trim();
    if (
      term.length < MIN_KEY_TERM_CHARS ||
      term.length > MAX_KEY_TERM_CHARS ||
      !HAS_LETTER_OR_DIGIT.test(term) ||
      definition.length === 0 ||
      definition.length > MAX_KEY_TERM_DEFINITION_CHARS
    ) {
      onDiscard('size');
      continue;
    }
    if (checkLeak && findWholeWord(definition, answer)) {
      onDiscard('leak');
      continue;
    }

    const match = findWholeWord(statement, term);
    if (!match) {
      onDiscard('notInStatement');
      continue;
    }
    const start = match.index;
    const end = start + match[0].length;
    if (chosen.some((other) => start < other.end && other.start < end)) {
      onDiscard('overlap');
      continue;
    }
    chosen.push({ term: match[0], definition, start, end });
  }

  return chosen
    .sort((a, b) => a.start - b.start)
    .map(({ term, definition }) => ({ term, definition }));
}

/** Total de termos, para o log: só o número, nunca o texto. */
export function countKeyTerms(
  questions: readonly { keyTerms: readonly unknown[] }[],
): number {
  return questions.reduce((sum, question) => sum + question.keyTerms.length, 0);
}

/**
 * A primeira ocorrência de `phrase` em `text` como palavra inteira, sem
 * diferenciar maiúsculas (o acento conta). Os espaços da frase casam com
 * qualquer espaço ou quebra de linha do texto.
 */
function findWholeWord(text: string, phrase: string): RegExpExecArray | null {
  const words = phrase.split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (words.length === 0) return null;
  const pattern = `(?<!${WORD_CHAR})${words.join('\\s+')}(?!${WORD_CHAR})`;
  return new RegExp(pattern, 'iu').exec(text);
}

/**
 * Só os caracteres de sintaxe: com a flag `u`, escapar `-` é erro, e o Node 22
 * ainda não tem `RegExp.escape`.
 */
function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
}
