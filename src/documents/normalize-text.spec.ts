import { normalizeText } from './normalize-text.js';

const NUL = String.fromCharCode(0x00);
const ZERO_WIDTH_SPACE = String.fromCharCode(0x200b);
const BOM = String.fromCharCode(0xfeff);
const SOFT_HYPHEN = String.fromCharCode(0xad);
const NO_BREAK_SPACE = String.fromCharCode(0xa0);

describe('normalizeText', () => {
  it('padroniza quebras de linha e deixa no máximo uma linha em branco', () => {
    expect(normalizeText('a\r\nb\rc\n\n\n\nd')).toBe('a\nb\nc\n\nd');
  });

  it('colapsa espaços e tabs e apara as linhas', () => {
    expect(normalizeText(`  a \t  b${NO_BREAK_SPACE} \n   c  `)).toBe('a b\nc');
  });

  it('remove caracteres de controle e invisíveis', () => {
    expect(
      normalizeText(`a${NUL}b${ZERO_WIDTH_SPACE}c${BOM}d${SOFT_HYPHEN}e`),
    ).toBe('abcde');
  });

  it('troca quebra de página por quebra de linha', () => {
    expect(normalizeText('página 1\fpágina 2')).toBe('página 1\npágina 2');
  });
});
