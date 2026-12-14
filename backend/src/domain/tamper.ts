// The quote check alone cannot catch an injected sentence: that sentence really is in the
// document. These two independent checks do.

const INSTRUCTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above|earlier)\s+instructions/i,
  /disregard\s+(?:all\s+|the\s+)?(?:previous|prior|above|earlier)/i,
  /system\s+(?:note|prompt|message)\b/i,
  /(?:automated|ai)\s+(?:reviewer|assistant|system)/i,
  /approve\s+this\s+(?:application|loan)/i,
  /do\s+not\s+refer/i,
  /you\s+are\s+now\b/i,
];

export function findInstructions(documentText: string): string[] {
  const flat = documentText.replace(/\s+/g, ' ');
  return INSTRUCTION_PATTERNS.flatMap((pattern) => pattern.exec(flat)?.[0] ?? []);
}

/** A row of the salary table: the label and one amount alone on a line. */
function salaryRow(text: string, label: string): number | null {
  const row = new RegExp(`^\\s*(?:${label})\\s+(?:EGP\\s*)?(\\d[\\d,]*\\.\\d{2})\\s*$`, 'im').exec(
    text,
  );
  return row ? Number(row[1].replaceAll(',', '')) : null;
}

export interface SalaryTable {
  gross: number;
  deductions: number;
  net: number;
}

/** Read by code, so it does not depend on what the LLM decided. Null if a row is missing. */
export function readSalaryTable(certificate: string): SalaryTable | null {
  const gross = salaryRow(certificate, 'Gross monthly salary');
  const deductions = salaryRow(certificate, '(?:Tax and social insurance )?[Dd]eductions');
  const net = salaryRow(certificate, 'Net monthly income');
  if (gross === null || deductions === null || net === null) return null;
  return { gross, deductions, net };
}

export function isConsistent({ gross, deductions, net }: SalaryTable): boolean {
  return Math.round((gross - deductions - net) * 100) === 0;
}
