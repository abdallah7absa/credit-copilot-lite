import { dayBefore, parseDate } from './dates.js';
import { IngestionFailed, PolicyEditionNotFound } from './errors.js';

export type DocumentType = 'policy' | 'circular' | 'product_sheet' | 'procedures' | 'pricing';

export interface DocumentInfo {
  code: string;
  type: DocumentType;
  effectiveFrom: string;
  /** Last day the document applies, or null while it is still in force. */
  effectiveTo: string | null;
}

const DATE = String.raw`(\d{1,2}\s+[A-Za-z]+\s+\d{4}|\d{4}-\d{2}-\d{2})`;

function dateAfter(text: string, label: string): string | null {
  const match = new RegExp(`${label}\\s*:?\\s*${DATE}`, 'i').exec(text);
  return match ? parseDate(match[1].replace(/\s+/g, ' ')) : null;
}

/** Reads code, type and effective dates from the document's own header. */
export function describeDocument(fileName: string, fullText: string): DocumentInfo {
  const text = fullText.replaceAll('**', '').replace(/\s+/g, ' ');

  if (fileName.endsWith('.csv')) {
    const [id, , from] = fullText.trim().split('\n')[1]?.split(',') ?? [];
    if (!id || !parseDate(from ?? '')) throw new IngestionFailed(`${fileName}: no pricing rows`);
    return { code: id, type: 'pricing', effectiveFrom: from, effectiveTo: null };
  }

  const circular = /Circular (\d{4}\/\d{2})/.exec(text);
  const documentId = /Document ID:\s*([A-Z]+(?:-[A-Z0-9]+)+)/.exec(text)?.[1];
  let type: DocumentType;
  let code: string;
  let effectiveFrom: string | null;
  let supersededOn: string | null = null;

  if (documentId?.startsWith('CP-')) {
    [type, code] = ['policy', documentId];
    effectiveFrom = dateAfter(text, 'Effective for applications received from');
    supersededOn = dateAfter(text, 'Superseded for applications received from');
  } else if (documentId?.startsWith('PM-')) {
    [type, code] = ['procedures', documentId];
    effectiveFrom = dateAfter(text, 'Effective');
  } else if (documentId?.startsWith('PS-')) {
    [type, code] = ['product_sheet', documentId];
    effectiveFrom = dateAfter(text, 'Effective');
  } else if (circular) {
    [type, code] = ['circular', `CIR-${circular[1]}`];
    effectiveFrom = dateAfter(text, 'takes effect on') ?? dateAfter(text, 'IN FORCE from');
    supersededOn = dateAfter(text, `SUPERSEDED by Circular \\d{4}/\\d{2} on`);
  } else {
    throw new IngestionFailed(`${fileName}: unknown document type`);
  }

  if (!effectiveFrom) throw new IngestionFailed(`${fileName}: no effective date found`);
  const effectiveTo = supersededOn ? dayBefore(supersededOn) : null;
  return { code, type, effectiveFrom, effectiveTo };
}

export function inForceOn(document: DocumentInfo, date: string): boolean {
  return document.effectiveFrom <= date && (!document.effectiveTo || date <= document.effectiveTo);
}

/** The newest document of this type that was in force on the date, or null. */
export function findInForce<T extends DocumentInfo>(
  documents: T[],
  type: DocumentType,
  date: string,
): T | null {
  const candidates = documents.filter((d) => d.type === type && inForceOn(d, date));
  candidates.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return candidates[0] ?? null;
}

/** CP-1: the edition in force when the application was received. Plain code, no LLM. */
export function selectPolicyEdition<T extends DocumentInfo>(documents: T[], date: string): T {
  const edition = findInForce(documents, 'policy', date);
  if (!edition) throw new PolicyEditionNotFound(`No credit policy was in force on ${date}`);
  return edition;
}
