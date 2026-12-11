import type { GeneratedQuiz } from '../../src/quizzes/quizzes.schemas.js';

/** Material de estudo com texto suficiente para gerar um simulado. */
export const STUDY_TEXT = [
  'Fotossíntese',
  '',
  'A fotossíntese é o processo pelo qual plantas, algas e algumas bactérias convertem energia luminosa em energia química.',
  'Ela ocorre nos cloroplastos, onde a clorofila absorve a luz.',
  'Na fase clara, a água é quebrada e o oxigênio é liberado; na fase escura, o gás carbônico é fixado no ciclo de Calvin, produzindo glicose.',
].join('\n');

/**
 * O que a IA devolveria: a alternativa A é sempre a correta, antes do
 * embaralhamento. Cada questão traz um termo-chave que está no enunciado, e a
 * explicação dele não cita a resposta.
 */
export function fakeGeneratedQuiz(questionCount: number): GeneratedQuiz {
  return {
    title: 'Simulado: Fotossíntese',
    videoSearchQuery: 'fotossíntese aula',
    questions: Array.from({ length: questionCount }, (_, index) => ({
      statement: `Pergunta ${index + 1} sobre fotossíntese?`,
      options: [
        { id: 'A', text: `Resposta certa ${index + 1}` },
        { id: 'B', text: 'Errada 1' },
        { id: 'C', text: 'Errada 2' },
        { id: 'D', text: 'Errada 3' },
      ],
      correctOptionId: 'A',
      hint: `Dica ${index + 1}: pense no papel da luz.`,
      explanation: 'Explicação baseada no material.',
      keyTerms: [
        {
          term: 'fotossíntese',
          definition:
            'Processo em que as plantas usam a luz para produzir glicose.',
        },
      ],
    })),
  };
}
