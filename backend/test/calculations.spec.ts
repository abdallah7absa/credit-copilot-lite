import {
  debtBurdenRatio,
  isWithinDebtBurden,
  maximumEligibleAmount,
  monthlyInstallment,
} from '../src/domain/calculations.js';

// The worked example from the brief (section 2.3).
const example = { netIncome: 30_000, existingObligations: 4_000 };

describe('monthlyInstallment', () => {
  it('matches the worked example', () => {
    expect(monthlyInstallment(300_000, 24, 60).toFixed(2)).toBe('8630.39');
  });

  it('matches the edition-change scenario', () => {
    expect(monthlyInstallment(350_000, 24, 60).toFixed(2)).toBe('10068.79');
  });

  it('divides evenly when the rate is zero', () => {
    expect(monthlyInstallment(12_000, 0, 12).toFixed(2)).toBe('1000.00');
  });
});

describe('debt burden ratio', () => {
  it('matches the worked example', () => {
    const ratio = debtBurdenRatio(4_000, monthlyInstallment(300_000, 24, 60), 30_000);
    expect(ratio.times(100).toFixed(2)).toBe('42.10');
  });

  it('passes exactly at the limit and fails just above it', () => {
    const atLimit = debtBurdenRatio(4_000, monthlyInstallment(12_000, 0, 12), 10_000);
    const above = debtBurdenRatio(4_000.01, monthlyInstallment(12_000, 0, 12), 10_000);

    expect(isWithinDebtBurden(atLimit, 50)).toBe(true);
    expect(isWithinDebtBurden(above, 50)).toBe(false);
  });

  it('works with no existing obligations', () => {
    const ratio = debtBurdenRatio(0, monthlyInstallment(300_000, 24, 60), 30_000);
    expect(ratio.times(100).toFixed(2)).toBe('28.77');
  });
});

describe('maximumEligibleAmount', () => {
  const terms = { annualRatePercent: 24, months: 60 };

  it('is 382,000 at a 50% limit (worked example)', () => {
    expect(maximumEligibleAmount({ ...example, ...terms, maxDbrPercent: 50 })).toBe(382_000);
  });

  it('is 330,000 at the 2025 limit of 45%', () => {
    expect(maximumEligibleAmount({ ...example, ...terms, maxDbrPercent: 45 })).toBe(330_000);
  });

  it('is zero when existing obligations already exceed the limit', () => {
    const input = { netIncome: 10_000, existingObligations: 5_000, maxDbrPercent: 45, ...terms };
    expect(maximumEligibleAmount(input)).toBe(0);
  });
});
