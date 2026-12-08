import { formatMaterial, type MaterialPart } from './quiz.prompt.js';

export interface BuiltMaterial {
  /** O que vai para a IA, com no máximo `maxChars` caracteres. */
  material: string;
  /** Algum arquivo passou da sua parte do limite e só o início dele foi usado. */
  truncated: boolean;
}

/**
 * Junta os textos dos arquivos (`formatMaterial`) sem passar de `maxChars`,
 * cabeçalhos incluídos. O limite é repartido de forma justa (`shareBudget`):
 * um arquivo curto entra inteiro, e só os longos são cortados.
 */
export function buildMaterial(
  parts: readonly MaterialPart[],
  maxChars: number,
): BuiltMaterial {
  // Os cabeçalhos são o que `formatMaterial` acrescenta aos textos.
  const headers = formatMaterial(
    parts.map((part) => ({ ...part, text: '' })),
  ).length;
  const budgets = shareBudget(
    parts.map((part) => part.text.length),
    Math.max(0, maxChars - headers),
  );

  const truncated = parts.some(
    (part, index) => part.text.length > budgets[index],
  );
  const fitted = parts.map((part, index) =>
    part.text.length > budgets[index]
      ? { ...part, text: truncateText(part.text, budgets[index]) }
      : part,
  );
  return { material: formatMaterial(fitted), truncated };
}

/**
 * Reparte `budget` entre itens de tamanhos `lengths`, do menor para o maior:
 * cada um recebe o que precisa até a parte igual do que sobrou, e o que um
 * item curto não usa fica para os seguintes. Devolve a parte de cada item, na
 * ordem de `lengths`.
 */
export function shareBudget(
  lengths: readonly number[],
  budget: number,
): number[] {
  const shares = lengths.map(() => 0);
  const bySize = lengths
    .map((_, index) => index)
    .sort((a, b) => lengths[a] - lengths[b]);

  let remaining = budget;
  bySize.forEach((index, position) => {
    const fairShare = Math.floor(remaining / (bySize.length - position));
    shares[index] = Math.min(lengths[index], fairShare);
    remaining -= shares[index];
  });
  return shares;
}

/** Corta em `maxChars`, recuando até a última quebra de linha ou espaço próximo. */
export function truncateText(text: string, maxChars: number): string {
  const cut = text.slice(0, maxChars);
  const boundary = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf(' '));
  return (boundary > maxChars * 0.9 ? cut.slice(0, boundary) : cut).trimEnd();
}
