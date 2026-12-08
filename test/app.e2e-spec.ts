import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { fakeGeneratedQuiz, STUDY_TEXT } from './fixtures/fake-quiz.js';

interface QuizBody {
  sourceFileName: string;
  difficulty: string;
  truncated: boolean;
  questions: {
    id: number;
    options: { id: string; text: string }[];
    correctOptionId: string;
  }[];
}

describe('EstudAI API (e2e)', () => {
  let app: INestApplication<App>;
  // A IA de mentira devolve sempre 20 questões; a API corta no que foi pedido.
  const model = new FakeModel(() => ({ object: fakeGeneratedQuiz(20) }));

  beforeAll(async () => {
    // Antes de importar o AppModule: o ConfigModule valida o ambiente ao carregar.
    process.env.DEEPSEEK_API_KEY = 'test-key';
    process.env.MAX_UPLOAD_MB = '1';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');

    const moduleRef = await overrideModels(
      Test.createTestingModule({ imports: [AppModule] }),
      { default: model },
    ).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const postQuiz = () => request(app.getHttpServer()).post('/api/quizzes');

  it('GET /health responde fora do prefixo /api', () => {
    return request(app.getHttpServer())
      .get('/health')
      .expect(200, { status: 'ok' });
  });

  it('gera um simulado a partir de um .txt', async () => {
    const res = await postQuiz()
      .field('questionCount', '5')
      .field('difficulty', 'easy')
      .attach('file', Buffer.from(STUDY_TEXT), 'fotossíntese.txt')
      .expect(200);

    const body = res.body as QuizBody;
    expect(body).toMatchObject({
      sourceFileName: 'fotossíntese.txt',
      difficulty: 'easy',
      truncated: false,
    });
    expect(body.questions).toHaveLength(5);
    for (const question of body.questions) {
      expect(question.options.map((option) => option.id)).toEqual([
        'A',
        'B',
        'C',
        'D',
      ]);
      expect(question.options.map((option) => option.id)).toContain(
        question.correctOptionId,
      );
    }
    expect(model.lastCall?.lastUserMessage).toContain('ciclo de Calvin');
  });

  it('usa 10 questões e dificuldade mista por padrão', async () => {
    const res = await postQuiz()
      .attach('file', Buffer.from(STUDY_TEXT), 'resumo.md')
      .expect(200);

    const body = res.body as QuizBody;
    expect(body.questions).toHaveLength(10);
    expect(body.difficulty).toBe('mixed');
  });

  it('responde 400 sem arquivo, com ou sem outros campos', async () => {
    for (const req of [postQuiz().field('questionCount', '5'), postQuiz()]) {
      const res = await req.expect(400);
      expect((res.body as { message: string }).message).toBe(
        'Envie um arquivo no campo "file".',
      );
    }
  });

  it('responde 400 para quantidade de questões fora do intervalo', () => {
    return postQuiz()
      .field('questionCount', '30')
      .attach('file', Buffer.from(STUDY_TEXT), 'aula.txt')
      .expect(400);
  });

  it('responde 415 para formato não suportado', () => {
    return postQuiz()
      .attach('file', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'foto.png')
      .expect(415);
  });

  it('responde 422 para material com pouco texto', () => {
    return postQuiz()
      .attach('file', Buffer.from('Só uma frase.'), 'curto.txt')
      .expect(422);
  });

  it('responde 413 acima do limite de upload', () => {
    return postQuiz()
      .attach('file', Buffer.alloc(1.5 * 1024 * 1024, 'a'), 'grande.txt')
      .expect(413);
  });

  it('libera CORS só para o front configurado', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'http://localhost:3000');
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );

    const other = await request(app.getHttpServer())
      .get('/health')
      .set('Origin', 'https://outro-site.example');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});
