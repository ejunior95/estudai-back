import { createDeepSeek } from '@ai-sdk/deepseek';
import type { AiModuleOptions } from '@nestjs/ai';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

/**
 * Modelos de linguagem da aplicação (`AiModule.forRootAsync`). A DeepSeek é o
 * modelo `default`; o id vem de `DEEPSEEK_MODEL`.
 *
 * As opções específicas da DeepSeek ficam aqui, e não nos serviços, para que
 * trocar de provedor seja mudar só esta fábrica.
 */
export function createAiOptions(
  config: ConfigService<Env, true>,
): AiModuleOptions {
  const deepSeek = createDeepSeek({
    apiKey: config.get('DEEPSEEK_API_KEY', { infer: true }),
    baseURL: config.get('DEEPSEEK_BASE_URL', { infer: true }),
  });

  return {
    models: {
      default: {
        model: deepSeek(config.get('DEEPSEEK_MODEL', { infer: true })),
        // Os modelos V4 "pensam" por padrão: mais lento e mais caro, sem ganho
        // relevante para gerar questões a partir de um material pronto.
        providerOptions: { deepseek: { thinking: { type: 'disabled' } } },
      },
    },
    defaults: {
      timeout: '120s',
      retry: { attempts: 2 },
    },
  };
}
