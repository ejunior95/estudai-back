import {
  BadRequestException,
  HttpException,
  Injectable,
  PayloadTooLargeException,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { catchError, throwError, type Observable } from 'rxjs';
import type { Env } from '../config/env.schema.js';
import { uploadTooLargeMessage } from './material-files.pipe.js';
import { MAX_FILES } from './quizzes.schemas.js';

/**
 * Troca as mensagens em inglês dos limites do Multer ("File too large", "Too
 * many files") por mensagens em pt-BR, prontas para a tela. Vai antes do
 * `FilesInterceptor` no `@UseInterceptors`, para envolvê-lo.
 */
@Injectable()
export class UploadErrorsInterceptor implements NestInterceptor {
  constructor(private readonly config: ConfigService<Env, true>) {}

  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    return next
      .handle()
      .pipe(
        catchError((error: unknown) => throwError(() => this.translate(error))),
      );
  }

  private translate(error: unknown): unknown {
    // O Nest guarda o MulterError original como `cause` da HttpException.
    if (!(error instanceof HttpException)) return error;
    switch (multerErrorCode(error.cause)) {
      case 'LIMIT_FILE_SIZE':
        return new PayloadTooLargeException(
          uploadTooLargeMessage(
            this.config.get('MAX_UPLOAD_MB', { infer: true }),
          ),
          { cause: error.cause },
        );
      case 'LIMIT_FILE_COUNT':
      // Mais arquivos que o maxCount do FilesInterceptor, ou outro campo.
      case 'LIMIT_UNEXPECTED_FILE':
        return new BadRequestException(
          `Envie no máximo ${MAX_FILES} arquivos, no campo "file".`,
          { cause: error.cause },
        );
      default:
        return error;
    }
  }
}

function multerErrorCode(cause: unknown): string | undefined {
  return typeof cause === 'object' &&
    cause !== null &&
    'name' in cause &&
    cause.name === 'MulterError' &&
    'code' in cause &&
    typeof cause.code === 'string'
    ? cause.code
    : undefined;
}
