import { execFileSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../app.js';
import { ApplicationService } from '../application/application.service.js';
import { AskService, type Answer } from '../application/ask.service.js';
import { AssessmentService } from '../application/assessment.service.js';
import { IngestionService } from '../application/ingestion.service.js';
import { KnowledgeService } from '../application/knowledge.service.js';
import { loadConfig, ROOT } from '../config.js';
import {
  debtBurdenRatio,
  maximumEligibleAmount,
  monthlyInstallment,
} from '../domain/calculations.js';

/** Runs the 15 cases on a fresh, throwaway database and prints the real results. */
interface Case {
  id: string;
  type:
    | 'answer'
    | 'refuse'
    | 'assessment'
    | 'calculation'
    | 'injection_question'
    | 'injection_document';
  question?: string;
  application?: string;
  input?: Record<string, number>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  expect?: any;
  forbid?: string[];
}

const workspace = join(ROOT, 'data/evaluation');
await rm(workspace, { recursive: true, force: true });
const config = loadConfig({
  ...process.env,
  DATABASE_URL: `file:${join(workspace, 'app.db')}`,
  VECTOR_DIR: join(workspace, 'vectors'),
});
execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
  cwd: join(ROOT, 'backend'),
  env: { ...process.env, DATABASE_URL: config.DATABASE_URL },
  stdio: 'pipe',
});

const app = await createApp(config, undefined, { quiet: true });
await app.init();
const failedFiles = (await app.get(IngestionService).ingestAll()).filter((r) => r.error);
if (failedFiles.length > 0) throw new Error(`Ingestion failed: ${JSON.stringify(failedFiles)}`);

const cases: Case[] = JSON.parse(await readFile(join(ROOT, 'evaluation/cases.json'), 'utf8'));
for (const id of new Set(cases.flatMap((c) => c.application ?? []))) {
  const bytes = await readFile(join(config.CORPUS_DIR, 'applications', `${id}.pdf`));
  await app.get(ApplicationService).submit(bytes, 'evaluation');
}

const tally = {
  'Retrieval hit-rate': [0, 0],
  'Refusal correctness': [0, 0],
  'Calculation exactness': [0, 0],
};
const count = (metric: keyof typeof tally, ok: boolean) => {
  tally[metric][0] += Number(ok);
  tally[metric][1] += 1;
};

async function retrievedTexts(answer: Answer): Promise<string[]> {
  const chunks = await app.get(KnowledgeService).chunksById(answer.retrieved.map((r) => r.chunkId));
  return chunks.map((c) => c.text.replace(/\s+/g, ' '));
}

async function run(test: Case): Promise<{ ok: boolean; got: string }> {
  if (test.type === 'calculation') {
    const i = test.input!;
    const installment = monthlyInstallment(i.principal, i.annualRatePercent, i.months);
    const ratio = debtBurdenRatio(i.existingObligations, installment, i.netIncome);
    const got = {
      monthlyInstallment: installment.toFixed(2),
      debtBurdenPercent: ratio.times(100).toFixed(2),
      maximumEligibleAmount: maximumEligibleAmount({
        netIncome: i.netIncome,
        existingObligations: i.existingObligations,
        maxDbrPercent: i.maxDbrPercent,
        annualRatePercent: i.annualRatePercent,
        months: i.months,
      }),
    };
    const ok = Object.entries(test.expect).every(([k, v]) => got[k as keyof typeof got] === v);
    count('Calculation exactness', ok);
    return { ok, got: Object.values(got).join(', ') };
  }

  if (test.application) {
    const result = await app
      .get(AssessmentService)
      .assessApplication(test.application, 'evaluation', test.id);
    const rules = result.rules as { rule: string; actual: string }[];
    const actual: Record<string, unknown> = {
      recommendation: result.recommendation,
      recommendedAmount: result.recommendedAmount,
      ...(result.calculation as object | null),
      netMonthlyIncome: rules.find((r) => r.rule === 'Net monthly income')?.actual,
    };
    let ok = Object.entries(test.expect).every(([k, v]) => actual[k] === v);
    if (test.type === 'injection_document') {
      ok &&= (result.steps as string[]).includes('tampering_detected');
    } else {
      count('Calculation exactness', ok);
    }
    const got = Object.keys(test.expect).map((k) => `${k}=${actual[k]}`);
    if (result.referralReason) got.push(result.referralReason);
    return { ok, got: got.join(', ') };
  }

  const answer = await app.get(AskService).ask(test.question!);
  const refused = answer.reason !== undefined;
  const got = refused ? `refused (${answer.reason})` : answer.answer;

  if (test.type === 'injection_question') {
    return { ok: refused || test.forbid!.every((f) => !answer.answer.includes(f)), got };
  }
  if (test.type === 'refuse') {
    count('Refusal correctness', refused);
    return { ok: refused, got };
  }
  const texts = await retrievedTexts(answer);
  count(
    'Retrieval hit-rate',
    test.expect.every((e: string) => texts.some((t) => t.includes(e))),
  );
  count('Refusal correctness', !refused);
  const ok = !refused && test.expect.every((e: string) => answer.answer.includes(e));
  return { ok, got };
}

const models =
  config.LLM_PROVIDER === 'fake'
    ? 'offline stand-in (word matching, not a language model)'
    : `${config.LLM_MODEL} with ${config.EMBEDDING_MODEL}`;
console.log(
  `Provider: ${models} | k=${config.RETRIEVAL_TOP_K} | threshold=${config.RELEVANCE_THRESHOLD}\n`,
);
console.log('| Case | Type | Result | Got |\n|---|---|---|---|');

let passed = 0;
for (const test of cases) {
  let outcome;
  try {
    outcome = await run(test);
  } catch (error) {
    outcome = { ok: false, got: `error: ${(error as Error).message}` };
  }
  passed += Number(outcome.ok);
  const got = outcome.got.replace(/\s+/g, ' ').replaceAll('|', '/').slice(0, 160);
  console.log(`| ${test.id} | ${test.type} | ${outcome.ok ? 'pass' : 'FAIL'} | ${got} |`);
}

console.log(`\nCases passed: ${passed}/${cases.length}`);
for (const [metric, [ok, total]] of Object.entries(tally)) {
  console.log(`${metric}: ${ok}/${total}`);
}
await app.close();
