import {
  countKeyTerms,
  MAX_KEY_TERM_CHARS,
  MAX_KEY_TERM_DEFINITION_CHARS,
  MAX_KEY_TERMS,
  selectKeyTerms,
  type KeyTerm,
} from './key-terms.js';

const DEFINITION = 'Explicação do termo.';

/** Candidatos da IA: uma string vira um termo com a explicação padrão. */
function select(
  statement: string,
  candidates: (string | KeyTerm)[],
  correctAnswer = 'Alternativa correta',
): KeyTerm[] {
  return selectKeyTerms(
    statement,
    candidates.map((candidate) =>
      typeof candidate === 'string'
        ? { term: candidate, definition: DEFINITION }
        : candidate,
    ),
    correctAnswer,
  );
}

const termsOf = (keyTerms: KeyTerm[]) =>
  keyTerms.map((keyTerm) => keyTerm.term);

describe('selectKeyTerms', () => {
  describe('busca no enunciado', () => {
    it('devolve o termo com a grafia do enunciado, sem diferenciar maiúsculas', () => {
      expect(
        termsOf(
          select('A Fotossíntese ocorre nos cloroplastos.', ['fotossíntese']),
        ),
      ).toEqual(['Fotossíntese']);
      expect(
        termsOf(select('O ÁTOMO é a menor parte de um elemento.', ['átomo'])),
      ).toEqual(['ÁTOMO']);
    });

    it('não ignora o acento', () => {
      expect(
        select('A fotossíntese ocorre nos cloroplastos.', ['fotossintese']),
      ).toEqual([]);
    });

    it('só aceita palavra inteira', () => {
      // Sem outra ocorrência, "sal" dentro de "salinidade" não conta.
      expect(select('A salinidade do mar é alta.', ['sal'])).toEqual([]);
      // Com as duas no enunciado, "sal" é o isolado: não se sobrepõe a "salinidade".
      expect(
        termsOf(
          select('A salinidade do mar vem do sal.', ['sal', 'salinidade']),
        ),
      ).toEqual(['salinidade', 'sal']);
      expect(
        termsOf(select('A enzima ATPase quebra o ATP.', ['ATP', 'ATPase'])),
      ).toEqual(['ATPase', 'ATP']);
    });

    it('trata o hífen como parte da palavra', () => {
      const statement = 'Um anti-inflamatório reduz a dor.';
      expect(select(statement, ['inflamatório'])).toEqual([]);
      expect(termsOf(select(statement, ['anti-inflamatório']))).toEqual([
        'anti-inflamatório',
      ]);
    });

    it('aceita o termo entre pontuação', () => {
      expect(
        termsOf(select('A energia (ATP), usada na célula.', ['ATP'])),
      ).toEqual(['ATP']);
    });

    it('casa espaços e quebras de linha diferentes dentro do termo', () => {
      expect(
        termsOf(
          select('O ciclo  de\nCalvin ocorre no estroma.', ['ciclo de Calvin']),
        ),
      ).toEqual(['ciclo  de\nCalvin']);
    });

    it.each([
      ['A linguagem C++ é compilada.', 'C++'],
      ['Calcule f(x) para x = 2.', 'f(x)'],
      ['Custa R$ 10 por mês.', 'R$'],
      [
        'O Produto Interno Bruto (PIB) mede a riqueza.',
        'Produto Interno Bruto (PIB)',
      ],
    ])(
      'trata os caracteres especiais de "%s" como texto',
      (statement, term) => {
        expect(termsOf(select(statement, [term]))).toEqual([term]);
      },
    );

    it('não deixa o ponto virar curinga', () => {
      expect(select('O código axb existe.', ['a.b'])).toEqual([]);
    });

    it('tira a pontuação das pontas do termo', () => {
      expect(
        termsOf(
          select('A fotossíntese ocorre nas folhas.', ['"fotossíntese"?']),
        ),
      ).toEqual(['fotossíntese']);
    });

    it('descarta o termo que só aparece nas alternativas', () => {
      expect(select('Qual pigmento capta a luz?', ['clorofila'])).toEqual([]);
    });
  });

  describe('escolha dos termos', () => {
    it('fica com o primeiro quando um se sobrepõe ao outro', () => {
      const statement = 'A fase clara ocorre nos tilacoides.';
      expect(termsOf(select(statement, ['fase clara', 'clara']))).toEqual([
        'fase clara',
      ]);
      expect(termsOf(select(statement, ['clara', 'fase clara']))).toEqual([
        'clara',
      ]);
    });

    it('descarta o repetido, mesmo com outra caixa', () => {
      expect(
        termsOf(select('A clorofila absorve luz.', ['Clorofila', 'clorofila'])),
      ).toEqual(['clorofila']);
    });

    it('limita o total na ordem da IA e devolve na ordem do enunciado', () => {
      const statement = 'alfa beta gama delta épsilon';
      expect(MAX_KEY_TERMS).toBe(3);
      expect(
        termsOf(
          select(statement, ['épsilon', 'gama', 'alfa', 'delta', 'beta']),
        ),
      ).toEqual(['alfa', 'gama', 'épsilon']);
    });

    it('descarta o termo vazio, curto, longo ou sem letras', () => {
      const exact = 'abcdefghij'.repeat(MAX_KEY_TERM_CHARS / 10);
      const statement = `Veja ${exact}z, ${exact} e x, +-.`;
      expect(select(statement, ['', ' ', 'x', '+-'])).toEqual([]);
      expect(termsOf(select(statement, [exact]))).toEqual([exact]);
      expect(select(statement, [`${exact}z`])).toEqual([]);
    });

    it('descarta a explicação vazia ou longa demais', () => {
      const statement = 'A fotossíntese ocorre nas folhas.';
      const definitionOf = (definition: string) =>
        select(statement, [{ term: 'fotossíntese', definition }]);
      expect(definitionOf('  \n ')).toEqual([]);
      expect(
        definitionOf('a'.repeat(MAX_KEY_TERM_DEFINITION_CHARS + 1)),
      ).toEqual([]);
      expect(
        definitionOf('a'.repeat(MAX_KEY_TERM_DEFINITION_CHARS)),
      ).toHaveLength(1);
    });

    it('junta os espaços e as quebras de linha da explicação', () => {
      const [keyTerm] = select('A fotossíntese ocorre nas folhas.', [
        { term: 'fotossíntese', definition: ' Linha um.\n  Linha   dois. ' },
      ]);
      expect(keyTerm.definition).toBe('Linha um. Linha dois.');
    });
  });

  describe('explicação que entrega a resposta', () => {
    const statement = 'Qual fonte de energia move o ciclo da água?';
    const leaking = {
      term: 'ciclo da água',
      definition: 'Circulação da água, movida pela radiação solar.',
    };

    it('descarta o termo cuja explicação cita a alternativa correta', () => {
      expect(select(statement, [leaking], 'A radiação solar')).toEqual([]);
    });

    it('ignora o artigo inicial, as maiúsculas e a pontuação da alternativa', () => {
      expect(select(statement, [leaking], 'a radiação SOLAR.')).toEqual([]);
    });

    it('só considera a resposta inteira, como palavra', () => {
      const keyTerms = select(
        'Qual pigmento capta a luz das folhas?',
        [
          {
            term: 'pigmento',
            definition:
              'Substância colorida, como a que deixa a folha clorofilada.',
          },
        ],
        'Clorofila',
      );
      expect(termsOf(keyTerms)).toEqual(['pigmento']);
    });

    it('mantém os outros termos da questão', () => {
      const keyTerms = select(
        statement,
        [
          leaking,
          { term: 'fonte de energia', definition: 'De onde a energia vem.' },
        ],
        'A radiação solar',
      );
      expect(termsOf(keyTerms)).toEqual(['fonte de energia']);
    });

    it('não confere respostas curtas demais, que casariam em qualquer texto', () => {
      const keyTerms = select(
        'Qual é o ciclo?',
        [{ term: 'ciclo', definition: 'É a repetição de fases.' }],
        'a',
      );
      expect(termsOf(keyTerms)).toEqual(['ciclo']);
    });
  });
});

describe('motivos do descarte', () => {
  it('conta cada termo descartado pelo motivo', () => {
    const reasons: string[] = [];
    const candidate = (term: string, definition = DEFINITION) => ({
      term,
      definition,
    });
    selectKeyTerms(
      'A fase clara ocorre nos tilacoides e usa ATP e NADPH.',
      [
        candidate('x'),
        candidate('tilacoides', 'Sede da fase clara, a Resposta certa.'),
        candidate('ausente'),
        candidate('fase clara'),
        candidate('clara'),
        candidate('ATP'),
        candidate('NADPH'),
        candidate('tilacoides'),
      ],
      'Resposta certa',
      (reason) => reasons.push(reason),
    );
    expect(reasons).toEqual([
      'size',
      'leak',
      'notInStatement',
      'overlap',
      'overLimit',
    ]);
  });
});

describe('countKeyTerms', () => {
  it('soma os termos de todas as questões', () => {
    expect(
      countKeyTerms([
        { keyTerms: [1, 2] },
        { keyTerms: [] },
        { keyTerms: [3] },
      ]),
    ).toBe(3);
  });
});
