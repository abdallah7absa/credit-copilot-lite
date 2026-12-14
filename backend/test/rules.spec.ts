import { assess, type AssessmentFacts } from '../src/domain/assessment.js';
import { selectPolicyEdition, type DocumentInfo } from '../src/domain/documents.js';
import { PolicyEditionNotFound } from '../src/domain/errors.js';
import type { PolicyLimits } from '../src/domain/policy-limits.js';
import { findRate } from '../src/domain/pricing.js';

const citation = { chunkId: 'TEST#1', documentCode: 'TEST', clause: 'T-1' };
const limit = (value: number) => ({ value, citation });

const limits: PolicyLimits = {
  minEmploymentMonths: limit(6),
  minNetIncome: limit(10_000),
  minAge: limit(21),
  maxAgeAtMaturity: limit(60),
  minBureauScore: limit(600),
  maxCertificateAgeDays: limit(60),
  maxDbrPercent: limit(45),
  minAmount: limit(20_000),
  maxAmount: limit(1_000_000),
  minTenorMonths: limit(12),
  maxTenorMonths: limit(60),
  clauses: { employment: citation, defaults: citation, referral: citation, documents: citation },
};

const facts = (changes: Partial<AssessmentFacts> = {}): AssessmentFacts => ({
  applicationDate: '2025-04-01',
  dateOfBirth: '1990-01-01',
  requestedAmount: 100_000,
  tenorMonths: 60,
  employer: 'Acme',
  netMonthlyIncome: 100_000,
  existingMonthlyObligations: 0,
  employmentStartDate: '2020-01-01',
  bureauScore: 700,
  hasDefault: false,
  permanentEmployment: true,
  certificateIssuedDate: '2025-03-25',
  tamperFindings: [],
  rate: { annualRatePercent: 24, citation },
  ...changes,
});

const recommend = (changes: Partial<AssessmentFacts>) =>
  assess(facts(changes), limits).recommendation;

describe('age at maturity', () => {
  // With a 60 month tenor, an applicant aged 55 reaches exactly 60.
  it('passes exactly at the limit', () => {
    expect(recommend({ dateOfBirth: '1970-04-01' })).toBe('approve');
  });

  it('fails one year over', () => {
    expect(recommend({ dateOfBirth: '1969-04-01' })).toBe('decline');
  });
});

describe('product amount limits', () => {
  it.each([20_000, 1_000_000])('accepts %i', (requestedAmount) => {
    expect(recommend({ requestedAmount, netMonthlyIncome: 100_000 })).toBe('approve');
  });

  it.each([19_999, 1_000_001])('declines %i', (requestedAmount) => {
    expect(recommend({ requestedAmount })).toBe('decline');
  });
});

describe('other rules', () => {
  it('passes a bureau score at the minimum and refers one below it', () => {
    expect(recommend({ bureauScore: 600 })).toBe('approve');
    expect(recommend({ bureauScore: 599 })).toBe('refer');
  });

  it('declines when even the smallest loan is unaffordable', () => {
    expect(recommend({ netMonthlyIncome: 10_000, existingMonthlyObligations: 4_400 })).toBe(
      'decline',
    );
  });

  it('declines a reported default', () => {
    expect(recommend({ hasDefault: true })).toBe('decline');
  });

  it('refers an employee of the bank, but not of a company with a similar name', () => {
    expect(recommend({ employer: 'Delta Commercial Bank' })).toBe('refer');
    expect(recommend({ employer: 'Delta Textile Industries' })).toBe('approve');
  });

  it('refers a salary certificate older than 60 days', () => {
    expect(recommend({ certificateIssuedDate: '2025-01-31' })).toBe('approve');
    expect(recommend({ certificateIssuedDate: '2025-01-30' })).toBe('refer');
  });
});

describe('selectPolicyEdition', () => {
  const policy = (code: string, from: string, to: string | null): DocumentInfo => ({
    code,
    type: 'policy',
    effectiveFrom: from,
    effectiveTo: to,
  });
  const editions = [
    policy('CP-2024', '2024-01-01', '2025-02-28'),
    policy('CP-2025', '2025-03-01', null),
  ];

  it.each([
    ['2025-02-28', 'CP-2024'],
    ['2025-03-01', 'CP-2025'],
  ])('picks the edition in force on %s', (date, code) => {
    expect(selectPolicyEdition(editions, date).code).toBe(code);
  });

  it('throws when no edition was in force', () => {
    expect(() => selectPolicyEdition(editions, '2023-12-31')).toThrow(PolicyEditionNotFound);
  });
});

describe('findRate', () => {
  const csv = `document_id,version,effective_from,tenor_from_months,tenor_to_months,segment,annual_rate_percent
PT,1.0,2024-01-01,12,36,standard,22.00
PT,1.0,2024-01-01,37,60,standard,24.00
PT,1.0,2024-01-01,37,60,payroll_transfer,22.00`;

  it('selects by tenor band and segment', () => {
    expect(findRate(csv, 36, 'standard', '2025-01-01')).toBe(22);
    expect(findRate(csv, 37, 'standard', '2025-01-01')).toBe(24);
    expect(findRate(csv, 60, 'payroll_transfer', '2025-01-01')).toBe(22);
  });

  it('returns null outside every band', () => {
    expect(findRate(csv, 6, 'standard', '2025-01-01')).toBeNull();
  });
});
