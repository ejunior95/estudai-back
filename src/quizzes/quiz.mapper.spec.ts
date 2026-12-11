import { fakeGeneratedQuiz } from '../../test/fixtures/fake-quiz.js';
import { toQuizResponse, type QuizMeta } from './quiz.mapper.js';

describe('toQuizResponse', () => {
  const meta: QuizMeta = {
    topic: null,
    sourceFileNames: ['aula.pdf'],
    difficulty: 'mixed',
    truncated: false,
    questionCount: 3,
    videos: [],
  };

  it('numera as questões e descarta as que passam do pedido', () => {
    const quiz = toQuizResponse(fakeGeneratedQuiz(5), meta);
    expect(quiz.questions.map((question) => question.id)).toEqual([1, 2, 3]);
  });

  it('embaralha as alternativas sem perder a resposta correta', () => {
    const quiz = toQuizResponse(fakeGeneratedQuiz(3), meta);
    quiz.questions.forEach((question, index) => {
      expect(question.options.map((option) => option.id)).toEqual([
        'A',
        'B',
        'C',
        'D',
      ]);
      const correct = question.options.find(
        (option) => option.id === question.correctOptionId,
      );
      expect(correct?.text).toBe(`Resposta certa ${index + 1}`);
    });
  });

  it('remapeia as letras conforme a nova ordem', () => {
    // Com random() = 0, o Fisher–Yates leva a alternativa A para o fim.
    const quiz = toQuizResponse(
      fakeGeneratedQuiz(1),
      { ...meta, questionCount: 1 },
      () => 0,
    );
    expect(quiz.questions[0].options.map((option) => option.text)).toEqual([
      'Errada 1',
      'Errada 2',
      'Errada 3',
      'Resposta certa 1',
    ]);
    expect(quiz.questions[0].correctOptionId).toBe('D');
  });

  it('preenche id, data e metadados dos arquivos', () => {
    const quiz = toQuizResponse(fakeGeneratedQuiz(3), {
      ...meta,
      sourceFileNames: ['aula.pdf', 'resumo.md'],
      truncated: true,
    });
    expect(quiz).toMatchObject({
      title: 'Simulado: Fotossíntese',
      sourceFileNames: ['aula.pdf', 'resumo.md'],
      sourceFileName: 'aula.pdf, resumo.md',
      difficulty: 'mixed',
      truncated: true,
    });
    expect(quiz.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Date(quiz.createdAt).toISOString()).toBe(quiz.createdAt);
  });

  it('mantém a dica de cada questão e os termos de busca', () => {
    const quiz = toQuizResponse(fakeGeneratedQuiz(2), meta);
    expect(quiz.questions.map((question) => question.hint)).toEqual([
      'Dica 1: pense no papel da luz.',
      'Dica 2: pense no papel da luz.',
    ]);
    expect(quiz.videoSearchQuery).toBe('fotossíntese aula');
  });

  it('leva o assunto e os vídeos do simulado por assunto', () => {
    const video = {
      id: 'abcdefghijk',
      title: 'Aula de fotossíntese',
      channelTitle: 'Canal',
      url: 'https://www.youtube.com/watch?v=abcdefghijk',
      thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
    };
    const quiz = toQuizResponse(fakeGeneratedQuiz(3), {
      ...meta,
      topic: 'Fotossíntese',
      sourceFileNames: [],
      videos: [video],
    });
    expect(quiz).toMatchObject({
      topic: 'Fotossíntese',
      sourceFileNames: [],
      sourceFileName: '',
      videos: [video],
    });
  });
});
