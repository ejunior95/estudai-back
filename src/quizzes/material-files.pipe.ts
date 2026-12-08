import {
  BadRequestException,
  Injectable,
  PayloadTooLargeException,
  type PipeTransform,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import type { SourceDocument } from '../documents/document-text.service.js';

/** 413: a soma dos arquivos passou de `MAX_UPLOAD_MB`. Mesmo texto no front. */
export function uploadTooLargeMessage(maxMb: number): string {
  return `Os arquivos passam de ${maxMb} MB no total. Envie menos arquivos ou uma parte do material por vez.`;
}

/**
 * Os arquivos do campo `file`: exige ao menos um e confere a soma dos tamanhos
 * com `MAX_UPLOAD_MB`, que o Multer só sabe aplicar a cada arquivo.
 */
@Injectable()
export class MaterialFilesPipe implements PipeTransform<
  Express.Multer.File[] | undefined,
  SourceDocument[]
> {
  constructor(private readonly config: ConfigService<Env, true>) {}

  transform(files: Express.Multer.File[] | undefined): SourceDocument[] {
    if (!files?.length) {
      throw new BadRequestException(
        'Envie ao menos um arquivo no campo "file".',
      );
    }

    const maxMb = this.config.get('MAX_UPLOAD_MB', { infer: true });
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > maxMb * 1024 * 1024) {
      throw new PayloadTooLargeException(uploadTooLargeMessage(maxMb));
    }

    return files.map((file) => ({
      fileName: file.originalname,
      content: file.buffer,
    }));
  }
}
