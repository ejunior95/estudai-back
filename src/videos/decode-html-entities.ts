const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * Decodifica as entidades HTML que a YouTube Data API põe nos títulos
 * (`&quot;`, `&#39;`, `&amp;`...). O front mostra o texto como texto, então
 * decodificar não abre espaço para HTML.
 */
export function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(#x[\da-f]+|#\d+|[a-z]+);/gi,
    (entity, code: string) => {
      if (code.startsWith('#')) {
        const hex = code[1] === 'x' || code[1] === 'X';
        const point = Number.parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
        return point >= 0 && point <= 0x10ffff
          ? String.fromCodePoint(point)
          : entity;
      }
      return NAMED_ENTITIES[code.toLowerCase()] ?? entity;
    },
  );
}
