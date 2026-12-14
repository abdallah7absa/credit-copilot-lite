import type { z } from 'zod';
import { InvalidLLMOutput } from '../domain/errors.js';

/** Nothing the model says is used until it parses as JSON and matches the schema. */
export function parseLlmJson<T>(text: string, schema: z.ZodType<T>): T {
  let data: unknown;
  try {
    data = JSON.parse(text.replace(/^\s*```(?:json)?|```\s*$/g, ''));
  } catch {
    throw new InvalidLLMOutput('The model did not return JSON');
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join('.') || 'root').join(', ');
    throw new InvalidLLMOutput(`The model's JSON does not match the schema: ${fields}`);
  }
  return parsed.data;
}
