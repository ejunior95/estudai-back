import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Env } from './config/env.schema.js';

/**
 * Configuração HTTP da aplicação, compartilhada por `main.ts` e pelos testes e2e
 * para que os dois rodem com o mesmo prefixo, proxy, CORS e validação.
 */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get<ConfigService<Env, true>>(ConfigService);

  // O Railway põe um proxy na frente do app: o IP do aluno vem do último
  // endereço do X-Forwarded-For. Sem isso, o rate limit veria todos os alunos
  // com o IP do proxy.
  app.set('trust proxy', 1);
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableCors({
    origin: config
      .get('FRONTEND_URL', { infer: true })
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  });
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
}
