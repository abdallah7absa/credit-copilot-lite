import { inForceOn, type DocumentInfo } from './documents.js';
import { parseDate } from './dates.js';

/**
 * The dates a question is about. A full date means that day, a bare year means the end of that
 * year, and a question that names no time is about today.
 */
export function datesInQuestion(question: string, today: string): string[] {
  const full = question.match(/\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+\d{4}/g) ?? [];
  const dates = full.map(parseDate).filter((date) => date !== null);
  if (dates.length > 0) return dates;

  const years = question.match(/\b20\d{2}\b/g) ?? [];
  return years.length > 0 ? [...new Set(years)].map((year) => `${year}-12-31`) : [today];
}

/**
 * Policies and circulars are limited to the dates asked about, so a superseded rule is not
 * quoted by accident. The other documents have a single version.
 */
export function documentsInScope<T extends DocumentInfo>(
  documents: T[],
  question: string,
  today: string,
): T[] {
  if (/\b(?:superseded|previous|old|earlier|changed?|differ\w*)\b/i.test(question)) {
    return documents;
  }
  const dates = datesInQuestion(question, today);
  return documents.filter(
    (d) =>
      (d.type !== 'policy' && d.type !== 'circular') || dates.some((date) => inForceOn(d, date)),
  );
}

const numbers = (text: string) =>
  (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replaceAll(',', '')));

/** Numbers in an answer that appear in none of its sources, so the model made them up. */
export function unsupportedNumbers(answer: string, sources: string[]): number[] {
  const known = new Set(sources.flatMap(numbers));
  return numbers(answer).filter((n) => !known.has(n));
}
