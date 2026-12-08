import {
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { minimalDocx } from '../../test/fixtures/minimal-docx.js';
import { minimalPdf } from '../../test/fixtures/minimal-pdf.js';
import { DocumentTextService } from './document-text.service.js';

describe('DocumentTextService', () => {
  const service = new DocumentTextService();
  const extract = (fileName: string, content: Buffer) =>
    service.extract({ fileName, content });

  it('lê .txt em UTF-8, com e sem BOM', async () => {
    await expect(
      extract('a.txt', Buffer.from('Fotossíntese é vida')),
    ).resolves.toEqual({ type: 'txt', text: 'Fotossíntese é vida' });

    const withBom = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('Clorofila'),
    ]);
    await expect(extract('a.txt', withBom)).resolves.toMatchObject({
      text: 'Clorofila',
    });
  });

  it('lê .txt salvo em Windows-1252 e em UTF-16', async () => {
    await expect(
      extract('ansi.txt', Buffer.from('Fotossíntese e ação', 'latin1')),
    ).resolves.toMatchObject({ text: 'Fotossíntese e ação' });

    const utf16 = Buffer.concat([
      Buffer.from([0xff, 0xfe]),
      Buffer.from('Ciclo de Calvin', 'utf16le'),
    ]);
    await expect(extract('u16.txt', utf16)).resolves.toMatchObject({
      text: 'Ciclo de Calvin',
    });
  });

  it('mantém o markdown como texto, normalizado', async () => {
    await expect(
      extract('resumo.md', Buffer.from('# Título\r\n\r\n\r\n- item  um')),
    ).resolves.toEqual({ type: 'md', text: '# Título\n\n- item um' });
  });

  it('extrai o texto de um PDF', async () => {
    const pdf = minimalPdf('A fotossintese ocorre nos cloroplastos.');
    await expect(extract('aula.pdf', pdf)).resolves.toEqual({
      type: 'pdf',
      text: 'A fotossintese ocorre nos cloroplastos.',
    });
  });

  it('extrai o texto de um .docx, um parágrafo por bloco', async () => {
    const docx = minimalDocx([
      'Fotossíntese',
      'Ocorre nos cloroplastos & depende de luz.',
    ]);
    await expect(extract('aula.docx', docx)).resolves.toEqual({
      type: 'docx',
      text: 'Fotossíntese\n\nOcorre nos cloroplastos & depende de luz.',
    });
  });

  it('responde 415 para formato não suportado, citando o arquivo', async () => {
    const result = extract('foto.png', Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    await expect(result).rejects.toThrow(UnsupportedMediaTypeException);
    await expect(result).rejects.toThrow('"foto.png"');
  });

  it('responde 422 para PDF corrompido, citando o arquivo', async () => {
    const result = extract(
      'quebrado.pdf',
      Buffer.from('%PDF-1.4 conteúdo inválido'),
    );
    await expect(result).rejects.toThrow(UnprocessableEntityException);
    await expect(result).rejects.toThrow('"quebrado.pdf"');
  });

  it('responde 422 para .docx corrompido', async () => {
    const zipHeaderOnly = Buffer.concat([
      Buffer.from([0x50, 0x4b, 0x03, 0x04]),
      Buffer.alloc(64),
    ]);
    await expect(extract('quebrado.docx', zipHeaderOnly)).rejects.toThrow(
      UnprocessableEntityException,
    );
  });
});
