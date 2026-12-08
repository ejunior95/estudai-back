import { UnprocessableEntityException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { fakeGeneratedQuiz } from '../../test/fixtures/fake-quiz.js';
import { DocumentTextService } from '../documents/document-text.service.js';
import { QuizGeneratorService } from './quiz-generator.service.js';
import { QuizzesService } from './quizzes.service.js';

const MAX_INPUT_CHARS = 1_000;

describe('QuizzesService', () => {
  const documents = { extract: vi.fn() };
  const generator = { generate: vi.fn() };
  let service: QuizzesService;

  const file = { fileName: 'aula.txt', content: Buffer.from('conteúdo') };
  const input = { questionCount: 5, difficulty: 'mixed' as const };

  beforeEach(async () => {
    vi.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        QuizzesService,
        { provide: DocumentTextService, useValue: documents },
        { provide: QuizGeneratorService, useValue: generator },
        { provide: ConfigService, useValue: { get: () => MAX_INPUT_CHARS } },
      ],
    }).compile();
    service = moduleRef.get(QuizzesService);
  });

  it('gera o simulado a partir do texto extraído', async () => {
    const text = 'Fotossíntese e clorofila. '.repeat(10).trim();
    documents.extract.mockResolvedValue({ type: 'txt', text });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));

    const quiz = await service.create(file, input);

    expect(generator.generate).toHaveBeenCalledWith(text, input);
    expect(quiz).toMatchObject({
      sourceFileName: 'aula.txt',
      difficulty: 'mixed',
      truncated: false,
    });
    expect(quiz.questions).toHaveLength(5);
  });

  it('corta o material acima de MAX_INPUT_CHARS e marca truncated', async () => {
    documents.extract.mockResolvedValue({
      type: 'txt',
      text: 'palavra '.repeat(500).trim(),
    });
    generator.generate.mockResolvedValue(fakeGeneratedQuiz(5));

    const quiz = await service.create(file, input);

    const [material] = generator.generate.mock.calls[0] as [string];
    expect(material.length).toBeLessThanOrEqual(MAX_INPUT_CHARS);
    expect(material.endsWith('palavra')).toBe(true);
    expect(quiz.truncated).toBe(true);
  });

  it('responde 422 quando há pouco texto, sem chamar a IA', async () => {
    documents.extract.mockResolvedValue({ type: 'pdf', text: 'curto' });

    await expect(service.create(file, input)).rejects.toThrow(
      UnprocessableEntityException,
    );
    expect(generator.generate).not.toHaveBeenCalled();
  });
});
