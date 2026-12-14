import { PolicyLimitNotFound } from './errors.js';
import type { Citation, PolicyChunk } from './types.js';
import type { AuthorityLimits } from './approval.js';

export interface Limit {
  value: number;
  citation: Citation;
}

export interface PolicyLimits {
  minEmploymentMonths: Limit;
  minNetIncome: Limit;
  minAge: Limit;
  maxAgeAtMaturity: Limit;
  minBureauScore: Limit;
  maxCertificateAgeDays: Limit;
  maxDbrPercent: Limit;
  minAmount: Limit;
  maxAmount: Limit;
  minTenorMonths: Limit;
  maxTenorMonths: Limit;
  /** Clauses cited by rules that have no number in them. */
  clauses: {
    employment: Citation;
    defaults: Citation;
    referral: Citation;
    documents: Citation;
  };
}

export interface LimitSources {
  policy: PolicyChunk[];
  productSheet: PolicyChunk[];
  procedures: PolicyChunk[];
  /** Empty when no circular was in force. */
  circular: PolicyChunk[];
}

const citationOf = (chunk: PolicyChunk, clause = chunk.clauseId): Citation => ({
  chunkId: chunk.id,
  documentCode: chunk.documentCode,
  clause,
});

function chunk(chunks: PolicyChunk[], clauseId: string): PolicyChunk {
  const found = chunks.find((c) => c.clauseId === clauseId);
  if (!found) throw new PolicyLimitNotFound(`Clause ${clauseId} is not in the knowledge base`);
  return found;
}

const toNumber = (text: string) => Number(text.replaceAll(',', ''));

function read(source: PolicyChunk, pattern: RegExp, clause?: string, text = source.text): Limit {
  const match = pattern.exec(text.replace(/\s+/g, ' '));
  if (!match) {
    throw new PolicyLimitNotFound(
      `Could not read a limit from ${source.documentCode} ${clause ?? source.clauseId}`,
    );
  }
  return { value: toNumber(match[1]), citation: citationOf(source, clause) };
}

/** One row of the CP-3 criteria table. */
function criterion(section: PolicyChunk, id: string, pattern: RegExp): Limit {
  const row = section.text.split(/(?=CP-3\.\d)/).find((part) => part.startsWith(id));
  return read(section, pattern, id, row ?? '');
}

const stricter = (a: Limit, b: Limit | null) => (b && b.value < a.value ? b : a);

/**
 * Every number comes from the ingested documents, never from the source code, and keeps a
 * citation. If a limit cannot be read the assessment is referred.
 */
export function readPolicyLimits(sources: LimitSources): PolicyLimits {
  const eligibility = chunk(sources.policy, 'CP-3');
  const product = chunk(sources.productSheet, 'PS-3');
  const circularTenor = sources.circular.find((c) => c.clauseId === 'C-1');
  const circularDbr = sources.circular.find(
    (c) => c.clauseId === 'C-2' && /debt burden ratio of/i.test(c.text.replace(/\s+/g, ' ')),
  );

  return {
    minEmploymentMonths: criterion(eligibility, 'CP-3.2', /(\d+)\s+months/),
    minNetIncome: criterion(eligibility, 'CP-3.3', /EGP\s*([\d,]+)/),
    minAge: criterion(eligibility, 'CP-3.4', /(\d+)\s+years/),
    maxAgeAtMaturity: criterion(eligibility, 'CP-3.5', /(\d+)\s+years/),
    minBureauScore: criterion(eligibility, 'CP-3.6', /Minimum\s+(\d+)/i),
    maxCertificateAgeDays: read(chunk(sources.policy, 'CP-5'), /within the last (\d+) days/i),
    // The stricter of the bank's limit and the regulator's limit wins.
    maxDbrPercent: stricter(
      read(chunk(sources.policy, 'CP-4.1'), /exceed (\d+)\s*%/i),
      circularDbr ? read(circularDbr, /debt burden ratio of (\d+)\s*%/i) : null,
    ),
    minAmount: read(product, /Minimum loan amount\D*?([\d,]+)/i),
    maxAmount: read(product, /Maximum loan amount\D*?([\d,]+)/i),
    minTenorMonths: read(product, /Minimum tenor\D*?(\d+)/i),
    maxTenorMonths: stricter(
      read(product, /Maximum tenor\D*?(\d+)/i),
      circularTenor ? read(circularTenor, /(\d+)\s*months/i) : null,
    ),
    clauses: {
      employment: citationOf(eligibility, 'CP-3.1'),
      defaults: citationOf(chunk(sources.policy, 'CP-6')),
      referral: citationOf(chunk(sources.policy, 'CP-8')),
      documents: citationOf(chunk(sources.procedures, 'PM-7')),
    },
  };
}

/** PM-2. Loan officers may not approve anything. */
export function readAuthorityLimits(procedures: PolicyChunk[]): AuthorityLimits {
  const table = chunk(procedures, 'PM-2');
  return {
    loan_officer: read(table, /Loan Officer EGP ([\d,]+)/).value,
    credit_officer: read(table, /(?<!Senior )Credit Officer EGP ([\d,]+)/).value,
    senior_credit_officer: read(table, /Senior Credit Officer EGP ([\d,]+)/).value,
  };
}
