import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { fakeGeneratedQuiz, STUDY_TEXT } from './fixtures/fake-quiz.js';
import { minimalPdf } from './fixtures/minimal-pdf.js';

interface QuizBody {
  sourceFileNames: string[];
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
  const messageOf = (res: { body: unknown }) =>
    (res.body as { message: string }).message;
  const tooLarge =
    'Os arquivos passam de 1 MB no total. Envie menos arquivos ou uma parte do material por vez.';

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
      sourceFileNames: ['fotossíntese.txt'],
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

  it('gera um simulado a partir de vários arquivos de formatos diferentes', async () => {
    const pdfLines = Array.from(
      { length: 5 },
      () => 'A fotossintese ocorre nos cloroplastos das celulas vegetais.',
    );
    const res = await postQuiz()
      .field('questionCount', '5')
      .attach('file', Buffer.from(STUDY_TEXT), 'fotossíntese.txt')
      .attach('file', minimalPdf(pdfLines), 'aula.pdf')
      .attach('file', Buffer.from(`# Resumo\n\n${STUDY_TEXT}`), 'resumo.md')
      .expect(200);

    const body = res.body as QuizBody;
    expect(body.sourceFileNames).toEqual([
      'fotossíntese.txt',
      'aula.pdf',
      'resumo.md',
    ]);
    expect(body.sourceFileName).toBe('fotossíntese.txt, aula.pdf, resumo.md');
    expect(body.questions).toHaveLength(5);

    const prompt = model.lastCall?.lastUserMessage ?? '';
    expect(prompt).toContain('=== Arquivo 1 de 3: fotossíntese.txt ===');
    expect(prompt).toContain('=== Arquivo 2 de 3: aula.pdf ===');
    expect(prompt).toContain('=== Arquivo 3 de 3: resumo.md ===');
    expect(prompt).toContain('cloroplastos das celulas vegetais');
  });

  it('responde 400 sem arquivo, com ou sem outros campos', async () => {
    for (const req of [postQuiz().field('questionCount', '5'), postQuiz()]) {
      const res = await req.expect(400);
      expect(messageOf(res)).toBe('Envie ao menos um arquivo no campo "file".');
    }
  });

  it('responde 400 com mais de 5 arquivos', async () => {
    let req = postQuiz();
    for (let i = 1; i <= 6; i++) {
      req = req.attach('file', Buffer.from(STUDY_TEXT), `aula-${i}.txt`);
    }
    const res = await req.expect(400);
    expect(messageOf(res)).toBe('Envie no máximo 5 arquivos, no campo "file".');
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

  it('responde 415 citando o arquivo inválido no meio de outros', async () => {
    const res = await postQuiz()
      .attach('file', Buffer.from(STUDY_TEXT), 'aula.txt')
      .attach('file', Buffer.from([0x89, 0x50, 0x4e, 0x47]), 'foto.png')
      .expect(415);
    expect(messageOf(res)).toContain('"foto.png"');
  });

  it('responde 422 para material com pouco texto', () => {
    return postQuiz()
      .attach('file', Buffer.from('Só uma frase.'), 'curto.txt')
      .expect(422);
  });

  it('responde 413 para um arquivo acima do limite de upload', async () => {
    const res = await postQuiz()
      .attach('file', Buffer.alloc(1.5 * 1024 * 1024, 'a'), 'grande.txt')
      .expect(413);
    expect(messageOf(res)).toBe(tooLarge);
  });

  it('responde 413 quando a soma dos arquivos passa do limite', async () => {
    const res = await postQuiz()
      .attach('file', Buffer.alloc(0.6 * 1024 * 1024, 'a'), 'parte-1.txt')
      .attach('file', Buffer.alloc(0.6 * 1024 * 1024, 'b'), 'parte-2.txt')
      .expect(413);
    expect(messageOf(res)).toBe(tooLarge);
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
