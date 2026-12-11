import { UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { fakeGeneratedQuiz } from '../../test/fixtures/fake-quiz.js';
import { DocumentTextService } from '../documents/document-text.service.js';
import { YoutubeSearchService } from '../videos/youtube-search.service.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { QuizzesService, TOPIC_REJECTION_MESSAGES } from './quizzes.service.js';

const MAX_INPUT_CHARS = 1_000;

describe('QuizzesService', () => {
  const documents = { extract: vi.fn() };
  const generator = { generate: vi.fn(), checkTopic: vi.fn() };
  const videos = { search: vi.fn() };
  let service: QuizzesService;

  const file = { fileName: 'aula.txt', content: Buffer.from('conteúdo') };
  const longText = (word: string) => `${word} `.repeat(30).trim();
  const input = {
    questionCount: 5,
    difficulty: 'mixed' as const,
    previousQuestions: [],
  };
  const video = {
    id: 'abcdefghijk',
    title: 'Aula de fotossíntese',
    channelTitle: 'Canal',
    url: 'https://www.youtube.com/watch?v=abcdefghijk',
    thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    videos.search.mockResolvedValue([]);
    const moduleRef = await Test.createTestingModule({
      providers: [
        QuizzesService,
        { provide: DocumentTextService, useValue: documents },
        { provide: QuizGeneratorService, useValue: generator },
        { provide: YoutubeSearchService, useValue: videos },
        { provide: ConfigService, useValue: { get: () => MAX_INPUT_CHARS } },
      ],
    }).compile();
    service = moduleRef.get(QuizzesService);
  });

  it('gera o simulado a partir do texto extraído', async () => {
    const text = 'Fotossíntese e clorofila. '.repeat(10).trim();
    documents.extract.mockResolvedValue({ type: 'txt', text });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));

    const quiz = await service.create([file], input);

    expect(generator.generate).toHaveBeenCalledWith(
      { kind: 'material', text },
      input,
    );
    expect(quiz).toMatchObject({
      topic: null,
      sourceFileNames: ['aula.txt'],
      sourceFileName: 'aula.txt',
      difficulty: 'mixed',
      truncated: false,
      videos: [],
    });
    expect(quiz.questions).toHaveLength(5);
  });

  it('busca vídeos com os termos que a IA sugeriu', async () => {
    documents.extract.mockResolvedValue({
      type: 'txt',
      text: longText('clorofila'),
    });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));
    videos.search.mockResolvedValue([video]);

    const quiz = await service.create([file], input);

    expect(videos.search).toHaveBeenCalledWith('fotossíntese aula');
    expect(quiz.videos).toEqual([video]);
    expect(quiz.videoSearchQuery).toBe('fotossíntese aula');
  });

  it('repassa as questões anteriores para a IA', async () => {
    documents.extract.mockResolvedValue({
      type: 'txt',
      text: longText('clorofila'),
    });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));
    const again = { ...input, previousQuestions: ['Pergunta 1?'] };

    await service.create([file], again);

    expect(generator.generate).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'material' }),
      again,
    );
  });

  it('corta o material acima de MAX_INPUT_CHARS e marca truncated', async () => {
    documents.extract.mockResolvedValue({
      type: 'txt',
      text: 'palavra '.repeat(500).trim(),
    });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));

    const quiz = await service.create([file], input);

    const [source] = generator.generate.mock.calls[0] as [{ text: string }];
    expect(source.text.length).toBeLessThanOrEqual(MAX_INPUT_CHARS);
    expect(source.text.endsWith('palavra')).toBe(true);
    expect(quiz.truncated).toBe(true);
  });

  it('responde 422 quando há pouco texto, sem chamar a IA', async () => {
    documents.extract.mockResolvedValue({ type: 'pdf', text: 'curto' });

    await expect(service.create([file], input)).rejects.toThrow(
      UnprocessableEntityException,
    );
    expect(generator.generate).not.toHaveBeenCalled();
    expect(videos.search).not.toHaveBeenCalled();
  });

  it('junta vários arquivos, de formatos diferentes, com um cabeçalho cada', async () => {
    const pdf = { fileName: 'aula.pdf', content: Buffer.from('%PDF-') };
    const md = { fileName: 'resumo.md', content: Buffer.from('# Resumo') };
    documents.extract
      .mockResolvedValueOnce({ type: 'pdf', text: longText('clorofila') })
      .mockResolvedValueOnce({ type: 'md', text: longText('estômato') });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));

    const quiz = await service.create([pdf, md], input);

    expect(documents.extract.mock.calls).toEqual([[pdf], [md]]);
    const [source] = generator.generate.mock.calls[0] as [{ text: string }];
    expect(source.text).toContain(
      `=== Arquivo 1 de 2: aula.pdf ===\n${longText('clorofila')}`,
    );
    expect(source.text).toContain(
      `=== Arquivo 2 de 2: resumo.md ===\n${longText('estômato')}`,
    );
    expect(quiz).toMatchObject({
      sourceFileNames: ['aula.pdf', 'resumo.md'],
      truncated: false,
    });
  });

  it('responde 422 citando o arquivo com pouco texto, sem chamar a IA', async () => {
    documents.extract
      .mockResolvedValueOnce({ type: 'txt', text: longText('clorofila') })
      .mockResolvedValueOnce({ type: 'pdf', text: '' });

    const result = service.create(
      [file, { fileName: 'escaneado.pdf', content: Buffer.from('%PDF-') }],
      input,
    );
    await expect(result).rejects.toThrow(UnprocessableEntityException);
    await expect(result).rejects.toThrow('"escaneado.pdf"');
    expect(generator.generate).not.toHaveBeenCalled();
  });

  describe('createFromTopic', () => {
    const topicInput = { ...input, topic: 'Revolução Francesa' };

    it('gera o simulado quando a IA aceita o assunto', async () => {
      generator.checkTopic.mockResolvedValue('ok');
      generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));
      videos.search.mockResolvedValue([video]);

      const quiz = await service.createFromTopic(topicInput);

      expect(generator.checkTopic).toHaveBeenCalledWith('Revolução Francesa');
      expect(generator.generate).toHaveBeenCalledWith(
        { kind: 'topic', topic: 'Revolução Francesa' },
        topicInput,
      );
      expect(quiz).toMatchObject({
        topic: 'Revolução Francesa',
        sourceFileNames: [],
        sourceFileName: '',
        truncated: false,
        videos: [video],
      });
      expect(quiz.questions).toHaveLength(5);
    });

    it.each(Object.entries(TOPIC_REJECTION_MESSAGES))(
      'responde 422 para o veredito %s, sem gerar o simulado',
      async (verdict, message) => {
        generator.checkTopic.mockResolvedValue(verdict);

        const result = service.createFromTopic(topicInput);

        await expect(result).rejects.toThrow(UnprocessableEntityException);
        await expect(result).rejects.toThrow(message);
        expect(generator.generate).not.toHaveBeenCalled();
        expect(videos.search).not.toHaveBeenCalled();
      },
    );
  });
});
