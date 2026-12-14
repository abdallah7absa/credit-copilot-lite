import { InvalidLLMOutput } from './errors.js';

/**
 * The LLM writes sentences containing {{placeholders}}; code puts the numbers in.
 * A memo with any digit of its own is rejected.
 */
export function renderMemo(draft: string, values: Record<string, string>): string {
  const withoutReferences = draft
    .replace(/\{\{\s*\w+\s*\}\}/g, '')
    // Clause and document codes such as CP-4.1 or CIR-2025/02 are names, not figures.
    .replace(/\b(?:CP|PM|PS|C|CIR)-\d+(?:[./-]\d+)*/g, '');
  if (/\d/.test(withoutReferences)) {
    throw new InvalidLLMOutput('The memo contains a number that was not inserted by code');
  }

  return draft.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(values, name)) {
      throw new InvalidLLMOutput(`The memo uses an unknown placeholder: ${name}`);
    }
    return values[name];
  });
}
