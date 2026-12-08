import { minimalPdf } from '../../test/fixtures/minimal-pdf.js';
import { detectDocumentType, getExtension } from './document-type.js';

const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
const OLE2 = Buffer.from([
  0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00,
]);

describe('detectDocumentType', () => {
  it('reconhece PDF pelo cabeçalho, com a extensão em qualquer caixa', () => {
    expect(detectDocumentType('Aula.PDF', minimalPdf('x'))).toBe('pdf');
  });

  it('recusa .pdf que não é PDF', () => {
    expect(
      detectDocumentType('falso.pdf', Buffer.from('não sou um pdf')),
    ).toBeNull();
  });

  it('reconhece .docx (ZIP) e .doc (OLE2) e recusa assinaturas trocadas', () => {
    expect(detectDocumentType('a.docx', ZIP)).toBe('docx');
    expect(detectDocumentType('a.doc', OLE2)).toBe('doc');
    expect(detectDocumentType('a.docx', OLE2)).toBeNull();
    expect(detectDocumentType('a.doc', ZIP)).toBeNull();
  });

  it('aceita texto em .txt e .md, inclusive UTF-16 com BOM', () => {
    expect(detectDocumentType('notas.txt', Buffer.from('olá'))).toBe('txt');
    expect(detectDocumentType('resumo.md', Buffer.from('# Título'))).toBe('md');
    const utf16 = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from('Aula', 'utf16le'),
    ]);
    expect(detectDocumentType('u16.txt', utf16)).toBe('txt');
  });

  it('recusa binário com extensão de texto', () => {
    expect(
      detectDocumentType('bin.txt', Buffer.from([0x41, 0x00, 0x42])),
    ).toBeNull();
  });

  it('recusa extensões não suportadas', () => {
    expect(
      detectDocumentType('foto.png', Buffer.from([0x89, 0x50, 0x4e, 0x47])),
    ).toBeNull();
    expect(detectDocumentType('sem-extensao', Buffer.from('texto'))).toBeNull();
  });
});

describe('getExtension', () => {
  it('devolve a última extensão em minúsculas', () => {
    expect(getExtension('Aula 3.DOCX')).toBe('docx');
    expect(getExtension('backup.tar.gz')).toBe('gz');
    expect(getExtension('LEIAME')).toBe('');
  });
});
