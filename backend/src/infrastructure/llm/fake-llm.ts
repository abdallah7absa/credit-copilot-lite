import { LlmProvider, type Completion, type CompletionRequest } from '../../application/ports.js';

const DIMENSIONS = 512;
const STOP_WORDS = new Set(
  'a an and are as at be by can do does for from how if in is it may of on or shall that the their there they this to under what when which who will with'.split(
    ' ',
  ),
);

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !STOP_WORDS.has(w));
}

/** Bag of words hashed into a fixed vector: no meaning, but stable and offline. */
function hashEmbedding(text: string): number[] {
  const vector = new Array<number>(DIMENSIONS).fill(0);
  for (const word of words(text)) {
    let hash = 2166136261;
    for (const char of word) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    vector[(hash >>> 0) % DIMENSIONS] += 1;
  }
  const length = Math.hypot(...vector) || 1;
  return vector.map((value) => value / length);
}

const toNumber = (text: string) => Number(text.replaceAll(',', ''));

function extraction(prompt: string) {
  const find = (pattern: RegExp) => {
    const match = pattern.exec(prompt);
    return { quote: match?.[0].trim() ?? '', value: match?.[1] ?? '' };
  };
  const income = find(/^[ \t]*Net monthly income +([\d,]+\.\d{2})[ \t]*$/m);
  const obligations = find(/Total monthly instalments +EGP ([\d,]+\.\d{2})/);
  const since = find(/since\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/);
  const score = find(/Bureau score +(\d+)/);
  const months =
    'january february march april may june july august september october november december';
  const [day, month, year] = since.value.split(/\s+/);
  const monthNumber = months.split(' ').indexOf(month?.toLowerCase()) + 1;

  return {
    netMonthlyIncome: { value: toNumber(income.value), quotedText: income.quote },
    existingMonthlyObligations: {
      value: toNumber(obligations.value),
      quotedText: obligations.quote,
    },
    employmentStartDate: {
      value: `${year}-${String(monthNumber).padStart(2, '0')}-${day?.padStart(2, '0')}`,
      quotedText: since.quote,
    },
    bureauScore: { value: toNumber(score.value), quotedText: score.quote },
  };
}

/** Picks the line sharing most words with the question and cites its passage. */
function answer(prompt: string) {
  const question = new Set(words(/<question>([\s\S]*?)<\/question>/.exec(prompt)?.[1] ?? ''));
  let best = { score: 0, line: '', id: '' };
  for (const [, id, body] of prompt.matchAll(/<passage id="([^"]+)">([\s\S]*?)<\/passage>/g)) {
    for (const line of body.split('\n')) {
      const score = words(line).filter((w) => question.has(w)).length;
      if (score > best.score) best = { score, line: line.trim(), id };
    }
  }
  return best.score === 0
    ? { answerable: false, answer: '', citations: [] }
    : { answerable: true, answer: best.line, citations: [best.id] };
}

const MEMO =
  'The applicant requested EGP {{requestedAmount}} over {{tenorMonths}} months. ' +
  'The recommendation is {{recommendation}}. The rule results and their clauses are listed below.';

/**
 * A stand-in for a real model, used by tests and for running without an API key.
 * It reads documents with regular expressions; its answers say nothing about LLM quality.
 */
export class FakeLlm extends LlmProvider {
  readonly embeddingModel = 'fake-hash-512';

  async complete({ task, user }: CompletionRequest): Promise<Completion> {
    const output =
      task === 'extract' ? extraction(user) : task === 'answer' ? answer(user) : { memo: MEMO };
    return { text: JSON.stringify(output), tokens: 0 };
  }

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map(hashEmbedding);
  }
}
