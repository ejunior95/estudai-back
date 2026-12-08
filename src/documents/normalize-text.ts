const LINE_BREAKS = /\r\n?|[\v\f]/g;
/** Caracteres de controle (exceto \n e \t) e de formatação invisíveis (BOM, zero-width, hífen suave). */
const INVISIBLE = /[^\P{Cc}\n\t]|\p{Cf}/gu;
const HORIZONTAL_SPACE = /[^\S\n]+/g;
const SPACE_AROUND_BREAK = / ?\n ?/g;
const EXTRA_BLANK_LINES = /\n{3,}/g;

/**
 * Texto simples e compacto para o prompt: quebras de linha Unix, sem caracteres
 * invisíveis, espaços repetidos colapsados e no máximo uma linha em branco seguida.
 */
export function normalizeText(raw: string): string {
  return raw
    .replace(LINE_BREAKS, '\n')
    .replace(INVISIBLE, '')
    .replace(HORIZONTAL_SPACE, ' ')
    .replace(SPACE_AROUND_BREAK, '\n')
    .replace(EXTRA_BLANK_LINES, '\n\n')
    .trim();
}
