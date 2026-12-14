import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

/** The repository root: two levels above backend/src (or backend/dist). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

dotenv.config({ path: resolve(ROOT, '.env'), quiet: true });

const password = z.string().min(8);
const path = (fallback: string) =>
  z
    .string()
    .default(fallback)
    .transform((value) => resolve(ROOT, value));

const schema = z
  .object({
    PORT: z.coerce.number().int().default(3000),
    JWT_SECRET: z.string().min(16),
    LOAN_OFFICER_PASSWORD: password.optional(),
    CREDIT_OFFICER_PASSWORD: password.optional(),
    SENIOR_OFFICER_PASSWORD: password.optional(),
    LLM_PROVIDER: z.enum(['gemini', 'fake']).default('gemini'),
    GEMINI_API_KEY: z.string().optional(),
    LLM_MODEL: z.string().default('gemini-3.5-flash-lite'),
    EMBEDDING_MODEL: z.string().default('gemini-embedding-001'),
    RETRIEVAL_TOP_K: z.coerce.number().int().min(1).default(5),
    RELEVANCE_THRESHOLD: z.coerce.number().min(0).max(1).default(0.6),
    DATABASE_URL: z.string().default('file:./data/app.db'),
    VECTOR_DIR: path('data/vectors'),
    CORPUS_DIR: path('corpus'),
    PROMPTS_DIR: path('backend/prompts'),
    MAX_UPLOAD_BYTES: z.coerce.number().int().default(2_097_152),
  })
  .refine((c) => c.LLM_PROVIDER !== 'gemini' || c.GEMINI_API_KEY, {
    message: 'GEMINI_API_KEY is required when LLM_PROVIDER=gemini',
    path: ['GEMINI_API_KEY'],
  })
  .transform((c) => ({
    ...c,
    // SQLite paths are resolved against the root, so it does not matter where we start from.
    DATABASE_URL: `file:${resolve(ROOT, c.DATABASE_URL.replace(/^file:/, ''))}`,
  }));

export type Config = z.infer<typeof schema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  // An empty value in .env means "not set".
  const set = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ''));
  const parsed = schema.safeParse(set);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid configuration. Check .env.\n${problems.join('\n')}`);
  }
  return parsed.data;
}
