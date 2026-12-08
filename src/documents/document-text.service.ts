import {
  Injectable,
  Logger,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import mammoth from 'mammoth';
import { PasswordException, PDFParse } from 'pdf-parse';
import WordExtractor from 'word-extractor';
import { decodeText } from './decode-text.js';
import { detectDocumentType, type DocumentType } from './document-type.js';
import { normalizeText } from './normalize-text.js';

/** Um arquivo recebido, já sem nada de HTTP. */
export interface SourceDocument {
  fileName: string;
  content: Buffer;
}

export interface ExtractedText {
  type: DocumentType;
  /** Texto simples e normalizado; pode ser vazio (ex.: PDF escaneado). */
  text: string;
}

/** Converte PDF, DOCX, DOC, TXT e MD em texto simples. */
@Injectable()
export class DocumentTextService {
  private readonly logger = new Logger(DocumentTextService.name);
  private readonly wordExtractor = new WordExtractor();

  async extract(document: SourceDocument): Promise<ExtractedText> {
    const type = detectDocumentType(document.fileName, document.content);
    if (!type) {
      throw new UnsupportedMediaTypeException(
        `Formato não suportado em "${document.fileName}". Envie arquivos PDF, DOCX, DOC, TXT ou MD.`,
      );
    }

    let raw: string;
    try {
      raw = await this.readRaw(type, document.content);
    } catch (error) {
      throw this.unreadable(type, document.fileName, error);
    }
    return { type, text: normalizeText(raw) };
  }

  private async readRaw(type: DocumentType, content: Buffer): Promise<string> {
    switch (type) {
      case 'pdf':
        return this.readPdf(content);
      case 'docx':
        return (await mammoth.extractRawText({ buffer: content })).value;
      case 'doc':
        return (await this.wordExtractor.extract(content)).getBody();
      case 'txt':
      case 'md':
        return decodeText(content);
    }
  }

  private async readPdf(content: Buffer): Promise<string> {
    // pdf.js quer um Uint8Array próprio (não um Buffer do pool do Node).
    const parser = new PDFParse({ data: new Uint8Array(content) });
    try {
      const result = await parser.getText({ pageJoiner: '' });
      return result.text;
    } finally {
      await parser.destroy();
    }
  }

  /** Mensagens com o nome do arquivo: o envio pode ter vários. O log não o leva. */
  private unreadable(
    type: DocumentType,
    fileName: string,
    error: unknown,
  ): UnprocessableEntityException {
    if (error instanceof PasswordException) {
      return new UnprocessableEntityException(
        `O PDF "${fileName}" está protegido por senha. Remova a senha e envie de novo.`,
      );
    }
    this.logger.warn('Falha ao ler o documento', {
      type,
      error: error instanceof Error ? error.message : String(error),
    });
    return new UnprocessableEntityException(
      `Não foi possível ler "${fileName}". Ele pode estar corrompido; tente salvá-lo de novo ou enviar em outro formato.`,
    );
  }
}
