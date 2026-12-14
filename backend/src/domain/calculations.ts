import { Decimal } from 'decimal.js';

// 40 significant digits: far more than money needs, so rounding happens only where we ask for it.
const Money = Decimal.clone({ precision: 40 });

const AMOUNT_STEP = 1000;

/** Reducing-balance installment: P × r ÷ (1 − (1 + r)^−n), rounded to 2 decimals half-up. */
export function monthlyInstallment(
  principal: number,
  annualRatePercent: number,
  months: number,
): Decimal {
  const rate = new Money(annualRatePercent).div(1200);
  const exact = rate.isZero()
    ? new Money(principal).div(months)
    : new Money(principal).times(rate).div(new Money(1).minus(rate.plus(1).pow(-months)));
  return exact.toDecimalPlaces(2, Money.ROUND_HALF_UP);
}

/** (existing obligations + new installment) ÷ net income, not rounded. */
export function debtBurdenRatio(
  existingObligations: number,
  installment: Decimal,
  netIncome: number,
): Decimal {
  return installment.plus(existingObligations).div(netIncome);
}

/** Compares the exact ratio with the limit; a ratio exactly at the limit passes. */
export function isWithinDebtBurden(ratio: Decimal, maxPercent: number): boolean {
  return ratio.lte(new Money(maxPercent).div(100));
}

export interface AffordabilityInput {
  netIncome: number;
  existingObligations: number;
  maxDbrPercent: number;
  annualRatePercent: number;
  months: number;
}

/** Largest principal, in steps of 1,000, whose installment keeps the DBR within the limit. */
export function maximumEligibleAmount(input: AffordabilityInput): number {
  const { netIncome, existingObligations, maxDbrPercent, annualRatePercent, months } = input;
  const cap = new Money(netIncome).times(maxDbrPercent).div(100).minus(existingObligations);
  if (cap.lte(0)) return 0;

  const fits = (principal: number) =>
    monthlyInstallment(principal, annualRatePercent, months).lte(cap);

  // Estimate with the inverse formula, then correct for the rounding of the installment.
  const rate = new Money(annualRatePercent).div(1200);
  const estimate = rate.isZero()
    ? cap.times(months)
    : cap.times(new Money(1).minus(rate.plus(1).pow(-months))).div(rate);
  let amount = estimate.div(AMOUNT_STEP).floor().times(AMOUNT_STEP).toNumber();

  while (fits(amount + AMOUNT_STEP)) amount += AMOUNT_STEP;
  while (amount > 0 && !fits(amount)) amount -= AMOUNT_STEP;
  return amount;
}
