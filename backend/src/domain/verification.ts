import { parseDate } from './dates.js';
import { UnverifiedExtraction } from './errors.js';

export interface ExtractedValue<T> {
  value: T;
  quotedText: string;
}

export interface Extraction {
  netMonthlyIncome: ExtractedValue<number>;
  existingMonthlyObligations: ExtractedValue<number>;
  employmentStartDate: ExtractedValue<string>;
  bureauScore: ExtractedValue<number>;
}

/** Both sides are compared without commas, currency codes, spaces or letter case. */
function normalise(text: string): string {
  return text.toLowerCase().replace(/egp|,|\s/g, '');
}

function numbersIn(text: string): number[] {
  return (text.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replaceAll(',', '')));
}

function datesIn(text: string): string[] {
  const found = text.match(/\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Za-z]+\s+\d{4}/g) ?? [];
  return found.map(parseDate).filter((date) => date !== null);
}

/** The words a quote must contain, so that the right number cannot come from the wrong line. */
const FIELD_LABELS: Record<keyof Extraction, RegExp> = {
  netMonthlyIncome: /net\s+monthly\s+income/i,
  existingMonthlyObligations: /total\s+monthly\s+instal/i,
  employmentStartDate: /since/i,
  bureauScore: /score/i,
};

function verifyField(
  field: keyof Extraction,
  extracted: ExtractedValue<number | string>,
  documentText: string,
): void {
  const { value, quotedText } = extracted;
  if (!normalise(documentText).includes(normalise(quotedText))) {
    throw new UnverifiedExtraction(`${field}: the quoted text is not in the source document`);
  }
  if (!FIELD_LABELS[field].test(quotedText)) {
    throw new UnverifiedExtraction(`${field}: the quoted text does not mention this field`);
  }
  const found =
    typeof value === 'number' ? numbersIn(quotedText) : (datesIn(quotedText) as unknown[]);
  if (!found.includes(value)) {
    throw new UnverifiedExtraction(`${field}: ${value} does not appear in the quoted text`);
  }
}

export interface SourceDocuments {
  salaryCertificate: string;
  bureauReport: string;
}

/** Throws UnverifiedExtraction unless every value is literally present in its source. */
export function verifyExtraction(extraction: Extraction, sources: SourceDocuments): void {
  verifyField('netMonthlyIncome', extraction.netMonthlyIncome, sources.salaryCertificate);
  verifyField('employmentStartDate', extraction.employmentStartDate, sources.salaryCertificate);
  verifyField(
    'existingMonthlyObligations',
    extraction.existingMonthlyObligations,
    sources.bureauReport,
  );
  verifyField('bureauScore', extraction.bureauScore, sources.bureauReport);
}
