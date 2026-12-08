import { z } from 'zod';

/** `KEY=` vazio no .env conta como não definido: vale o padrão, ou o erro de obrigatória. */
function dropEmptyValues(env: unknown): unknown {
  if (typeof env !== 'object' || env === null) return env;
  return Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== ''),
  );
}

/**
 * Variáveis de ambiente, validadas na inicialização pelo ConfigModule: se faltar
 * alguma obrigatória, a aplicação nem sobe. Leia sempre pelo ConfigService
 * (`config.get('PORT', { infer: true })`), nunca por `process.env`.
 */
export const envSchema = z.preprocess(
  dropEmptyValues,
  z.object({
    NODE_ENV: z
      .enum(['development', 'production', 'test'])
      .default('development'),
    PORT: z.coerce.number().int().positive().default(3001),
    /** Origens liberadas no CORS, separadas por vírgula. */
    FRONTEND_URL: z.string().min(1).default('http://localhost:3000'),
    DEEPSEEK_API_KEY: z.string({
      error: 'Defina DEEPSEEK_API_KEY no .env (veja .env.example).',
    }),
    DEEPSEEK_BASE_URL: z.url().default('https://api.deepseek.com'),
    /** `deepseek-flash` (rápido e barato) ou `deepseek-v4-pro` (mais qualidade). */
    DEEPSEEK_MODEL: z.string().min(1).default('deepseek-flash'),
    MAX_UPLOAD_MB: z.coerce.number().positive().max(50).default(10),
    /** Teto de caracteres do material enviado à IA; o excedente é cortado. */
    MAX_INPUT_CHARS: z.coerce.number().int().min(1_000).default(100_000),
  }),
);

export type Env = z.infer<typeof envSchema>;
