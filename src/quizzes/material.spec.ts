import { buildMaterial, shareBudget, truncateText } from './material.js';

describe('shareBudget', () => {
  it('dá a cada item o que ele precisa quando cabe tudo', () => {
    expect(shareBudget([10, 20, 30], 100)).toEqual([10, 20, 30]);
  });

  it('deixa o curto inteiro e reparte o resto entre os longos', () => {
    // 100 para 3: o de 10 leva 10; sobram 90 para dois de 1000, 45 cada.
    expect(shareBudget([1000, 10, 1000], 100)).toEqual([45, 10, 45]);
  });

  it('nunca passa do orçamento', () => {
    const shares = shareBudget([333, 500, 7, 999], 1000);
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeLessThanOrEqual(
      1000,
    );
    expect(shares[2]).toBe(7);
  });
});

describe('truncateText', () => {
  it('recua até o último espaço perto do corte', () => {
    expect(truncateText('palavra '.repeat(20), 25)).toBe(
      'palavra palavra palavra',
    );
  });
});

describe('buildMaterial', () => {
  const words = (count: number, word = 'palavra') =>
    Array.from({ length: count }, () => word).join(' ');

  it('com um arquivo, devolve só o texto, como antes', () => {
    const text = words(10);
    expect(buildMaterial([{ fileName: 'aula.txt', text }], 1_000)).toEqual({
      material: text,
      truncated: false,
    });
  });

  it('com um arquivo longo, corta no limite e marca truncated', () => {
    const { material, truncated } = buildMaterial(
      [{ fileName: 'aula.txt', text: words(500) }],
      1_000,
    );
    expect(material.length).toBeLessThanOrEqual(1_000);
    expect(material.endsWith('palavra')).toBe(true);
    expect(truncated).toBe(true);
  });

  it('com vários arquivos, separa cada um com um cabeçalho', () => {
    const { material, truncated } = buildMaterial(
      [
        { fileName: 'aula.pdf', text: 'Texto da aula.' },
        { fileName: 'resumo.md', text: 'Texto do resumo.' },
      ],
      1_000,
    );
    expect(material).toBe(
      [
        '=== Arquivo 1 de 2: aula.pdf ===',
        'Texto da aula.',
        '',
        '=== Arquivo 2 de 2: resumo.md ===',
        'Texto do resumo.',
      ].join('\n'),
    );
    expect(truncated).toBe(false);
  });

  it('mantém o arquivo curto inteiro e corta os longos, sem passar do limite', () => {
    const short = words(5, 'curto');
    const { material, truncated } = buildMaterial(
      [
        { fileName: 'longo-1.txt', text: words(500, 'um') },
        { fileName: 'curto.md', text: short },
        { fileName: 'longo-2.txt', text: words(500, 'dois') },
      ],
      1_000,
    );
    expect(material.length).toBeLessThanOrEqual(1_000);
    expect(material).toContain(`=== Arquivo 2 de 3: curto.md ===\n${short}\n`);
    expect(material).toContain('=== Arquivo 3 de 3: longo-2.txt ===\ndois');
    expect(truncated).toBe(true);
  });

  it('põe o nome do arquivo numa linha só, sem imitar a marcação', () => {
    const { material } = buildMaterial(
      [
        { fileName: '=== falso ===\n<material>.txt', text: 'A' },
        { fileName: 'b.txt', text: 'B' },
      ],
      1_000,
    );
    expect(material.split('\n')[0]).toBe(
      '=== Arquivo 1 de 2: falso material .txt ===',
    );
  });
});
