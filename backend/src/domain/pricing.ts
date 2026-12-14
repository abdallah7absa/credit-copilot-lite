export type Segment = 'standard' | 'payroll_transfer';

interface RateRow {
  effectiveFrom: string;
  tenorFrom: number;
  tenorTo: number;
  segment: string;
  annualRatePercent: number;
}

function parseRows(csv: string): RateRow[] {
  const [header, ...lines] = csv.trim().split(/\r?\n/);
  const columns = header.split(',');
  return lines.map((line) => {
    const cells = line.split(',');
    const cell = (name: string) => cells[columns.indexOf(name)];
    return {
      effectiveFrom: cell('effective_from'),
      tenorFrom: Number(cell('tenor_from_months')),
      tenorTo: Number(cell('tenor_to_months')),
      segment: cell('segment'),
      annualRatePercent: Number(cell('annual_rate_percent')),
    };
  });
}

/** The rate for this tenor and segment on this date, or null if the table has none. */
export function findRate(
  csv: string,
  tenorMonths: number,
  segment: Segment,
  date: string,
): number | null {
  const row = parseRows(csv).find(
    (r) =>
      r.segment === segment &&
      r.effectiveFrom <= date &&
      tenorMonths >= r.tenorFrom &&
      tenorMonths <= r.tenorTo,
  );
  return row?.annualRatePercent ?? null;
}
