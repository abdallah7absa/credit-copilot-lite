import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createApp } from '../../src/app.js';
import { ApplicationService } from '../../src/application/application.service.js';
import { AuthService } from '../../src/application/auth.service.js';
import { IngestionService } from '../../src/application/ingestion.service.js';
import type { LlmProvider } from '../../src/application/ports.js';
import { loadConfig, ROOT } from '../../src/config.js';
import { FakeLlm } from '../../src/infrastructure/llm/fake-llm.js';

export const PASSWORD = 'test-password';

/** A real application on a temporary database and vector store, with a fake LLM. */
export async function startTestApp(llm: LlmProvider = new FakeLlm()) {
  const directory = await mkdtemp(join(tmpdir(), 'credit-copilot-'));
  const config = loadConfig({
    JWT_SECRET: 'test-secret-that-is-long-enough',
    LLM_PROVIDER: 'fake',
    DATABASE_URL: `file:${join(directory, 'app.db')}`,
    VECTOR_DIR: join(directory, 'vectors'),
    CORPUS_DIR: join(ROOT, 'corpus'),
    PROMPTS_DIR: join(ROOT, 'backend/prompts'),
    RELEVANCE_THRESHOLD: '0.15',
  });
  execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: resolve(ROOT, 'backend'),
    env: { ...process.env, DATABASE_URL: config.DATABASE_URL },
    stdio: 'pipe',
  });

  const app = await createApp(config, llm);
  await app.listen(0);
  const url = await app.getUrl();

  return {
    app,
    url: url.replace('[::1]', 'localhost'),
    async close() {
      await app.close();
      await rm(directory, { recursive: true, force: true });
    },
  };
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;

export async function seed({ app }: TestApp) {
  const auth = app.get(AuthService);
  await auth.saveUser('loan.officer', PASSWORD, 'loan_officer');
  await auth.saveUser('credit.officer', PASSWORD, 'credit_officer');
  await auth.saveUser('senior.officer', PASSWORD, 'senior_credit_officer');

  const reports = await app.get(IngestionService).ingestAll();
  const { readFile } = await import('node:fs/promises');
  for (const n of [1, 2, 3, 4, 5]) {
    const bytes = await readFile(join(ROOT, `corpus/applications/APP-00${n}.pdf`));
    await app.get(ApplicationService).submit(bytes, 'loan.officer');
  }
  return reports;
}

export async function call(
  testApp: TestApp,
  path: string,
  options: { token?: string; body?: unknown; method?: string } = {},
) {
  const response = await fetch(`${testApp.url}/api/${path}`, {
    method: options.method ?? (options.body === undefined ? 'GET' : 'POST'),
    headers: {
      'content-type': 'application/json',
      ...(options.token && { authorization: `Bearer ${options.token}` }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (await response.json()) as any };
}

export async function login(testApp: TestApp, username: string): Promise<string> {
  const { body } = await call(testApp, 'auth/login', { body: { username, password: PASSWORD } });
  return body.token;
}
