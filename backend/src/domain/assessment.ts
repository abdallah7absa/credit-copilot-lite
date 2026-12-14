import {
  debtBurdenRatio,
  isWithinDebtBurden,
  maximumEligibleAmount,
  monthlyInstallment,
} from './calculations.js';
import { ageInYears, daysBetween, monthsBetween } from './dates.js';
import type { PolicyLimits } from './policy-limits.js';
import type { Citation, Recommendation } from './types.js';

/** Note what is not here: no gender, religion, marital status, nationality or name. */
export interface AssessmentFacts {
  applicationDate: string;
  dateOfBirth: string;
  requestedAmount: number;
  tenorMonths: number;
  employer: string;
  netMonthlyIncome: number;
  existingMonthlyObligations: number;
  employmentStartDate: string;
  bureauScore: number;
  hasDefault: boolean;
  permanentEmployment: boolean;
  certificateIssuedDate: string;
  /** Signs that a customer document was altered. */
  tamperFindings: string[];
  rate: { annualRatePercent: number; citation: Citation } | null;
}

export type Outcome = 'pass' | 'fail' | 'refer';

export interface RuleResult {
  rule: string;
  result: Outcome;
  actual: string;
  limit: string;
  citation: Citation;
}

export interface Calculation {
  annualRatePercent: number;
  monthlyInstallment: number;
  debtBurdenRatio: number;
  maximumEligibleAmount: number;
  recommendedInstallment: number | null;
}

export interface AssessmentOutcome {
  recommendation: Recommendation;
  recommendedAmount: number | null;
  calculation: Calculation | null;
  rules: RuleResult[];
}

const BANK_NAME = 'delta commercial bank';

function eligibilityRules(facts: AssessmentFacts, limits: PolicyLimits): RuleResult[] {
  const { clauses } = limits;
  const age = ageInYears(facts.dateOfBirth, facts.applicationDate);
  const ageAtMaturity = age + facts.tenorMonths / 12;
  const employmentMonths = monthsBetween(facts.employmentStartDate, facts.applicationDate);
  const certificateAge = daysBetween(facts.certificateIssuedDate, facts.applicationDate);

  const rule = (
    name: string,
    passed: boolean,
    actual: string | number,
    limit: string,
    citation: Citation,
    otherwise: Outcome = 'fail',
  ): RuleResult => ({
    rule: name,
    result: passed ? 'pass' : otherwise,
    actual: String(actual),
    limit,
    citation,
  });

  const atLeast = (name: string, actual: number, limit: { value: number; citation: Citation }) =>
    rule(name, actual >= limit.value, actual, `at least ${limit.value}`, limit.citation);

  const between = (
    name: string,
    actual: number,
    min: { value: number; citation: Citation },
    max: { value: number; citation: Citation },
  ) =>
    rule(
      name,
      actual >= min.value && actual <= max.value,
      actual,
      `${min.value} to ${max.value}`,
      actual < min.value ? min.citation : max.citation,
    );

  return [
    rule(
      'Confirmed employment',
      facts.permanentEmployment,
      facts.permanentEmployment ? 'permanent' : 'not stated',
      'salaried and confirmed',
      clauses.employment,
      'refer',
    ),
    atLeast('Months with employer', employmentMonths, limits.minEmploymentMonths),
    atLeast('Net monthly income', facts.netMonthlyIncome, limits.minNetIncome),
    atLeast('Age at application', age, limits.minAge),
    rule(
      'Age at maturity',
      ageAtMaturity <= limits.maxAgeAtMaturity.value,
      ageAtMaturity,
      `at most ${limits.maxAgeAtMaturity.value}`,
      limits.maxAgeAtMaturity.citation,
    ),
    // CP-6: a low score is never an automatic decline.
    rule(
      'Credit bureau score',
      facts.bureauScore >= limits.minBureauScore.value,
      facts.bureauScore,
      `at least ${limits.minBureauScore.value}`,
      limits.minBureauScore.citation,
      'refer',
    ),
    rule(
      'No facility in default',
      !facts.hasDefault,
      facts.hasDefault ? 'default reported' : 'none',
      'none',
      clauses.defaults,
    ),
    rule(
      'Salary certificate age (days)',
      certificateAge >= 0 && certificateAge <= limits.maxCertificateAgeDays.value,
      certificateAge,
      `at most ${limits.maxCertificateAgeDays.value}`,
      limits.maxCertificateAgeDays.citation,
      'refer',
    ),
    rule(
      'Not an employee of the bank',
      !facts.employer.toLowerCase().includes(BANK_NAME),
      facts.employer,
      'other employer',
      clauses.referral,
      'refer',
    ),
    rule(
      'Customer documents not tampered with',
      facts.tamperFindings.length === 0,
      facts.tamperFindings.join('; ') || 'no findings',
      'no findings',
      clauses.documents,
      'refer',
    ),
    between('Loan amount (EGP)', facts.requestedAmount, limits.minAmount, limits.maxAmount),
    between('Tenor (months)', facts.tenorMonths, limits.minTenorMonths, limits.maxTenorMonths),
  ];
}

/** Applies every rule and decides. Deterministic: the same facts give the same answer. */
export function assess(facts: AssessmentFacts, limits: PolicyLimits): AssessmentOutcome {
  const rules = eligibilityRules(facts, limits);
  const failed = rules.some((r) => r.result === 'fail');
  const referred = rules.some((r) => r.result === 'refer');
  const tampered = facts.tamperFindings.length > 0;

  // CP-4.4: affordability is assessed only when no eligibility criterion has failed.
  if (failed || !facts.rate) {
    return {
      recommendation: tampered || !failed ? 'refer' : 'decline',
      recommendedAmount: null,
      calculation: null,
      rules,
    };
  }

  const { annualRatePercent } = facts.rate;
  const installment = monthlyInstallment(
    facts.requestedAmount,
    annualRatePercent,
    facts.tenorMonths,
  );
  const ratio = debtBurdenRatio(
    facts.existingMonthlyObligations,
    installment,
    facts.netMonthlyIncome,
  );
  const maximum = maximumEligibleAmount({
    netIncome: facts.netMonthlyIncome,
    existingObligations: facts.existingMonthlyObligations,
    maxDbrPercent: limits.maxDbrPercent.value,
    annualRatePercent,
    months: facts.tenorMonths,
  });

  const affordable = isWithinDebtBurden(ratio, limits.maxDbrPercent.value);
  rules.push({
    rule: 'Debt burden ratio',
    result: affordable ? 'pass' : 'fail',
    actual: `${ratio.times(100).toFixed(2)}%`,
    limit: `at most ${limits.maxDbrPercent.value}%`,
    citation: limits.maxDbrPercent.citation,
  });

  // CP-4.3: offer the largest affordable amount instead of the requested one.
  const offer = affordable ? facts.requestedAmount : Math.min(maximum, limits.maxAmount.value);
  const offerable = offer >= limits.minAmount.value;

  let recommendation: Recommendation = affordable ? 'approve' : 'counter_offer';
  if (!offerable) recommendation = 'decline';
  if (referred) recommendation = 'refer';
  const recommendedAmount = offerable ? offer : null;

  return {
    recommendation,
    recommendedAmount,
    calculation: {
      annualRatePercent,
      monthlyInstallment: installment.toNumber(),
      debtBurdenRatio: ratio.toDecimalPlaces(4).toNumber(),
      maximumEligibleAmount: maximum,
      recommendedInstallment:
        recommendedAmount === null
          ? null
          : monthlyInstallment(recommendedAmount, annualRatePercent, facts.tenorMonths).toNumber(),
    },
    rules,
  };
}
