import { envSchema } from './env.schema.js';

describe('envSchema', () => {
  it('aplica os padrões e trata valores vazios como não definidos', () => {
    const env = envSchema.parse({
      DEEPSEEK_API_KEY: 'chave',
      PORT: '',
      MAX_UPLOAD_MB: '',
    });

    expect(env).toMatchObject({
      PORT: 3001,
      FRONTEND_URL: 'http://localhost:3000',
      DEEPSEEK_BASE_URL: 'https://api.deepseek.com',
      DEEPSEEK_MODEL: 'deepseek-flash',
      MAX_UPLOAD_MB: 10,
      MAX_INPUT_CHARS: 100_000,
      RATE_LIMIT_PER_MINUTE: 5,
      RATE_LIMIT_PER_DAY: 100,
    });
  });

  it('deixa a chave do YouTube opcional, e vazia conta como ausente', () => {
    const env = envSchema.parse({
      DEEPSEEK_API_KEY: 'chave',
      YOUTUBE_API_KEY: '',
    });
    expect(env.YOUTUBE_API_KEY).toBeUndefined();
  });

  it('converte números vindos como texto', () => {
    const env = envSchema.parse({ DEEPSEEK_API_KEY: 'chave', PORT: '4000' });
    expect(env.PORT).toBe(4000);
  });

  it('exige a chave da DeepSeek, com uma mensagem que diz o que fazer', () => {
    const result = envSchema.safeParse({ DEEPSEEK_API_KEY: '' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toContain('DEEPSEEK_API_KEY');
  });
});
