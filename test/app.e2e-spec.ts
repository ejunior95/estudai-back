import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { vi } from 'vitest';
import type { TopicVerdict } from '../src/quizzes/quizzes.schemas.js';
import { YoutubeSearchService } from '../src/videos/youtube-search.service.js';
import { fakeGeneratedQuiz, STUDY_TEXT } from './fixtures/fake-quiz.js';
import { minimalPdf } from './fixtures/minimal-pdf.js';

interface QuizBody {
  topic: string | null;
  sourceFileNames: string[];
  sourceFileName: string;
  difficulty: string;
  truncated: boolean;
  videoSearchQuery: string;
  videos: { id: string }[];
  questions: {
    id: number;
    statement: string;
    options: { id: string; text: string }[];
    correctOptionId: string;
    hint: string;
    keyTerms: { term: string; definition: string }[];
  }[];
}

const RATE_LIMIT_PER_MINUTE = 3;
const VIDEO = {
  id: 'abcdefghijk',
  title: 'Aula de fotossíntese',
  channelTitle: 'Canal',
  url: 'https://www.youtube.com/watch?v=abcdefghijk',
  thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
};

describe('EstudAI API (e2e)', () => {
  let app: NestExpressApplication;
  // Veredito da checagem do assunto; cada teste pode trocar.
  let topicVerdict: TopicVerdict = 'ok';
  // A IA de mentira responde a checagem do assunto ou devolve sempre 20
  // questões; a API corta no que foi pedido.
  const model = new FakeModel((call) =>
    call.instructions?.startsWith('Você avalia se um texto')
      ? { object: { verdict: topicVerdict } }
      : { object: fakeGeneratedQuiz(20) },
  );
  // Nunca chama o YouTube de verdade.
  const videos = { search: vi.fn() };

  beforeAll(async () => {
    // Antes de importar o AppModule: o ConfigModule valida o ambiente ao carregar.
    process.env.DEEPSEEK_API_KEY = 'test-key';
    process.env.MAX_UPLOAD_MB = '1';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    process.env.YOUTUBE_API_KEY = '';
    process.env.RATE_LIMIT_PER_MINUTE = String(RATE_LIMIT_PER_MINUTE);
    process.env.RATE_LIMIT_PER_DAY = '1000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/app.setup.js');

    const moduleRef = await overrideModels(
      Test.createTestingModule({ imports: [AppModule] }),
      { default: model },
    )
      .overrideProvider(YoutubeSearchService)
      .useValue(videos)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>();
    configureApp(app);
    await app.init();
  });

  beforeEach(() => {
    topicVerdict = 'ok';
    videos.search.mockReset();
    videos.search.mockResolvedValue([VIDEO]);
  });

  afterAll(async () => {
    await app.close();
  });

  // Cada requisição sai de um IP novo (atrás do proxy, pelo X-Forwarded-For),
  // para o rate limit não misturar os testes.
  let lastIp = 0;
  const nextIp = () => `10.0.${Math.floor(++lastIp / 250)}.${lastIp % 250}`;
  const postQuiz = (ip = nextIp()) =>
    request(app.getHttpServer())
      .post('/api/quizzes')
      .set('X-Forwarded-For', ip);
  const postTopic = (body?: object, ip = nextIp()) => {
    const req = request(app.getHttpServer())
      .post('/api/quizzes/from-topic')
      .set('X-Forwarded-For', ip);
    return body ? req.send(body) : req;
  };
  const messageOf = (res: { body: unknown }) =>
    (res.body as { message: string | string[] }).message;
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

  it('devolve a dica de cada questão e os vídeos sugeridos', async () => {
    const res = await postQuiz()
      .field('questionCount', '5')
      .attach('file', Buffer.from(STUDY_TEXT), 'fotossíntese.txt')
      .expect(200);

    const body = res.body as QuizBody;
    expect(body.topic).toBeNull();
    expect(body.videoSearchQuery).toBe('fotossíntese aula');
    expect(body.videos).toEqual([VIDEO]);
    expect(videos.search).toHaveBeenCalledWith('fotossíntese aula');
    for (const question of body.questions) {
      expect(question.hint).toMatch(/^Dica \d+/);
    }
  });

  it('devolve os termos-chave de cada questão, como estão no enunciado', async () => {
    const res = await postTopic({
      topic: 'Fotossíntese',
      questionCount: 5,
    }).expect(200);

    const body = res.body as QuizBody;
    expect(body.questions).toHaveLength(5);
    for (const question of body.questions) {
      expect(question.keyTerms).toEqual([
        { term: 'fotossíntese', definition: expect.any(String) as string },
      ]);
      expect(question.statement).toContain(question.keyTerms[0].term);
    }
  });

  it('manda as questões anteriores para a IA, depois do material', async () => {
    await postQuiz()
      .field('questionCount', '5')
      .field(
        'previousQuestions',
        JSON.stringify([
          'Qual pigmento capta a luz?',
          'Onde fica a clorofila?',
        ]),
      )
      .attach('file', Buffer.from(STUDY_TEXT), 'fotossíntese.txt')
      .expect(200);

    expect(model.lastCall?.lastUserMessage).toMatch(
      /<\/material>\n\n<questoes_anteriores>\n- Qual pigmento capta a luz\?\n- Onde fica a clorofila\?\n<\/questoes_anteriores>$/,
    );
  });

  it('responde 400 para previousQuestions que não é uma lista JSON', async () => {
    const res = await postQuiz()
      .field('previousQuestions', 'não é json')
      .attach('file', Buffer.from(STUDY_TEXT), 'fotossíntese.txt')
      .expect(400);
    expect(messageOf(res)).toEqual([
      'previousQuestions: Envie até 60 enunciados, numa lista JSON, cada um com até 300 caracteres.',
    ]);
  });

  it('gera um simulado a partir de um assunto', async () => {
    const res = await postTopic({
      topic: '  Revolução   Francesa ',
      questionCount: 5,
      difficulty: 'hard',
      previousQuestions: ['O que foi a Queda da Bastilha?'],
    }).expect(200);

    const body = res.body as QuizBody;
    expect(body).toMatchObject({
      topic: 'Revolução Francesa',
      sourceFileNames: [],
      sourceFileName: '',
      difficulty: 'hard',
      truncated: false,
      videos: [VIDEO],
    });
    expect(body.questions).toHaveLength(5);
    expect(model.lastCall?.lastUserMessage).toBe(
      '<assunto>\nRevolução Francesa\n</assunto>\n\n<questoes_anteriores>\n- O que foi a Queda da Bastilha?\n</questoes_anteriores>',
    );
  });

  it('responde 422 quando a IA recusa o assunto, sem gerar o simulado', async () => {
    topicVerdict = 'unclear';
    const calls = model.calls.length;

    const res = await postTopic({ topic: 'asdfgh' }).expect(422);

    expect(messageOf(res)).toContain('Não entendemos o assunto');
    // Só a checagem chamou a IA.
    expect(model.calls).toHaveLength(calls + 1);
    expect(videos.search).not.toHaveBeenCalled();
  });

  it('responde 400 para assunto curto demais ou sem corpo, sem chamar a IA', async () => {
    const calls = model.calls.length;
    const tooShort = 'topic: Escreva o assunto com 3 a 300 caracteres.';

    for (const req of [postTopic({ topic: ' a ' }), postTopic()]) {
      const res = await req.expect(400);
      expect(messageOf(res)).toEqual([tooShort]);
    }
    expect(model.calls).toHaveLength(calls);
  });

  it('libera o preflight de CORS do JSON para o front', async () => {
    const res = await request(app.getHttpServer())
      .options('/api/quizzes/from-topic')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204);
    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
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

  it('responde 429 depois do limite por minuto, somando as duas rotas e só para o mesmo IP', async () => {
    const ip = '203.0.113.7';
    // Pedidos inválidos (sem arquivo, assunto curto) também contam.
    await postQuiz(ip).expect(400);
    await postTopic({ topic: 'a' }, ip).expect(400);
    await postQuiz(ip).expect(400);
    expect(RATE_LIMIT_PER_MINUTE).toBe(3);

    const res = await postTopic({ topic: 'Fotossíntese' }, ip).expect(429);
    expect(messageOf(res)).toBe(
      'Muitos simulados em pouco tempo. Espere um minuto e tente de novo.',
    );
    await postQuiz('203.0.113.8').expect(400);
  });

  it('deixa o /health fora do rate limit', async () => {
    for (let i = 0; i <= RATE_LIMIT_PER_MINUTE + 1; i++) {
      await request(app.getHttpServer())
        .get('/health')
        .set('X-Forwarded-For', '198.51.100.1')
        .expect(200);
    }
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
