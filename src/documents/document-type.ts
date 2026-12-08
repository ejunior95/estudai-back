/** Formatos aceitos no upload, identificados pela extensão do arquivo. */
export const DOCUMENT_TYPES = ['pdf', 'docx', 'doc', 'txt', 'md'] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

const PDF_MARKER = '%PDF-';
/** A especificação admite lixo antes do cabeçalho do PDF, dentro do primeiro 1 KB. */
const PDF_HEADER_WINDOW = 1024;
/** .docx é um pacote ZIP. */
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
/** .doc (Word 97–2003) é um arquivo OLE2 (Compound File Binary). */
const OLE2_SIGNATURE = Buffer.from([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1,
]);

/** Extensão do nome do arquivo, em minúsculas e sem o ponto ('' se não houver). */
export function getExtension(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot === -1 ? '' : fileName.slice(dot + 1).toLowerCase();
}

/**
 * Tipo do documento pela extensão, confirmado pelos primeiros bytes (magic
 * numbers): o nome e o mimetype vêm do cliente e não bastam. Texto simples não
 * tem assinatura, então .txt/.md só precisam não ser binários.
 * Retorna `null` quando o arquivo não é de um tipo suportado.
 */
export function detectDocumentType(
  fileName: string,
  content: Buffer,
): DocumentType | null {
  const extension = getExtension(fileName);
  switch (extension) {
    case 'pdf':
      return content.subarray(0, PDF_HEADER_WINDOW).includes(PDF_MARKER)
        ? 'pdf'
        : null;
    case 'docx':
      return startsWith(content, ZIP_SIGNATURE) ? 'docx' : null;
    case 'doc':
      return startsWith(content, OLE2_SIGNATURE) ? 'doc' : null;
    case 'txt':
    case 'md':
      return looksLikeText(content) ? extension : null;
    default:
      return null;
  }
}

function startsWith(content: Buffer, signature: Buffer): boolean {
  return (
    content.length >= signature.length &&
    content.subarray(0, signature.length).equals(signature)
  );
}

/** Texto UTF-16 tem bytes nulos legítimos; nos demais casos, um NUL indica binário. */
function looksLikeText(content: Buffer): boolean {
  const utf16Bom =
    (content[0] === 0xff && content[1] === 0xfe) ||
    (content[0] === 0xfe && content[1] === 0xff);
  return utf16Bom || !content.includes(0);
}
