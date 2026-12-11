import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Env } from '../config/env.schema.js';
import { RATE_LIMITS } from './rate-limits.js';

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const MESSAGES: Record<(typeof RATE_LIMITS)[number], string> = {
  minute: 'Muitos simulados em pouco tempo. Espere um minuto e tente de novo.',
  day: 'O limite de simulados de hoje nesta rede foi atingido. Tente de novo amanhã.',
};

/**
 * Limite de simulados por IP: cada geração paga a DeepSeek, e a API é
 * pública (o CORS não barra `curl`). Um contador por IP para as duas rotas de
 * geração, em memória e por instância: zera a cada deploy.
 * Atrás do proxy do Railway, o IP vem do `trust proxy` (`configureApp()`).
 */
@Module({
  imports: [
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Em ordem: estourado o limite por minuto, o do dia não conta o pedido.
        throttlers: [
          {
            name: 'minute',
            ttl: MINUTE_MS,
            limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
          },
          {
            name: 'day',
            ttl: DAY_MS,
            limit: config.get('RATE_LIMIT_PER_DAY', { infer: true }),
          },
        ],
        // O padrão separa a conta por rota; aqui, uma só por limite e por IP.
        generateKey: (_context, tracker, name) => `${name}:${tracker}`,
        errorMessage: (_context, { key }) =>
          key.startsWith('day:') ? MESSAGES.day : MESSAGES.minute,
      }),
    }),
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class RateLimitModule {}
