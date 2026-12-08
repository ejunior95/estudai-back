const utf8Strict = new TextDecoder('utf-8', { fatal: true });
const windows1252 = new TextDecoder('windows-1252');

/**
 * Decodifica um .txt/.md. Com BOM, usa a codificação indicada (UTF-8 ou UTF-16);
 * sem BOM, tenta UTF-8 estrito e cai para Windows-1252, a codificação de muitos
 * .txt salvos no Windows em português. O TextDecoder já descarta o BOM.
 */
export function decodeText(content: Buffer): string {
  if (content[0] === 0xff && content[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(content);
  }
  if (content[0] === 0xfe && content[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(content);
  }
  try {
    return utf8Strict.decode(content);
  } catch {
    return windows1252.decode(content);
  }
}
