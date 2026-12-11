import { AiModule } from '@nestjs/ai';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { createObserveModule } from '@nestjs/observe';
import { envSchema } from './config/env.schema.js';
import { HealthModule } from './health/health.module.js';
import { createAiOptions } from './llm/ai-options.factory.js';
import { QuizzesModule } from './quizzes/quizzes.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';

export const { ObserveModule, ObserveInstrument } = createObserveModule();

@Module({
  imports: [
    // Distributed tracing, auto-correlated logs, request/job metrics, error
    // telemetry, alarms, and more — out of the box. Sign up at https://observe.nestjs.com,
    // then run `npx @nestjs/observe link` to write your key pair into .env.
    ObserveModule.forRoot({
      appKey: process.env.OBSERVE_APP_KEY ?? 'YOUR_APP_KEY',
      appSecret: process.env.OBSERVE_APP_SECRET ?? 'YOUR_APP_SECRET',
      serviceId: 'estudai-back',
      // O Observe grava a URL das chamadas de saída. Os termos de busca dos
      // vídeos vão no `?q=` da URL do YouTube e não podem ir para os traces.
      redaction: { keys: ['q'] },
    }),
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    AiModule.forRootAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: createAiOptions,
    }),
    RateLimitModule,
    HealthModule,
    QuizzesModule,
  ],
})
export class AppModule {}
