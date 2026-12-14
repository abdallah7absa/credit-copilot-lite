import { AssessmentService, extractionSchema } from '../src/application/assessment.service.js';
import { IngestionService } from '../src/application/ingestion.service.js';
import { KnowledgeService } from '../src/application/knowledge.service.js';
import type { Completion, CompletionRequest } from '../src/application/ports.js';
import { AskService, NOT_ENOUGH_INFORMATION } from '../src/application/ask.service.js';
import { PrismaService } from '../src/infrastructure/database/prisma.service.js';
import { FakeLlm } from '../src/infrastructure/llm/fake-llm.js';
import { seed, startTestApp, type TestApp } from './helpers/test-app.js';

/** The fake model, but each test can replace what it says. It records every prompt. */
class ScriptedLlm extends FakeLlm {
  prompts: string[] = [];
  override_?: (request: CompletionRequest) => string | undefined;

  override async complete(request: CompletionRequest): Promise<Completion> {
    this.prompts.push(request.user);
    const text = this.override_?.(request);
    return text === undefined ? super.complete(request) : { text, tokens: 7 };
  }
}

const llm = new ScriptedLlm();
let testApp: TestApp;
let reports: Awaited<ReturnType<typeof seed>>;

beforeAll(async () => {
  testApp = await startTestApp(llm);
  reports = await seed(testApp);
});
afterAll(() => testApp.close());
beforeEach(() => {
  llm.override_ = undefined;
  llm.prompts = [];
});

const assess = (id: string) =>
  testApp.app.get(AssessmentService).assessApplication(id, 'loan.officer', 'test-request');

const ruleResults = (assessment: { rules: unknown }) =>
  assessment.rules as { rule: string; result: string }[];

describe('ingestion and retrieval', () => {
  it('ingests the seven policy documents', () => {
    expect(reports.map((r) => r.status)).toEqual(Array(7).fill('ingested'));
  });

  it('creates no duplicates when run again', async () => {
    const knowledge = testApp.app.get(KnowledgeService);
    const before = await knowledge.documents();

    const again = await testApp.app.get(IngestionService).ingestAll();

    expect(again.every((r) => r.status === 'unchanged')).toBe(true);
    expect(await knowledge.documents()).toEqual(before);
  });

  it('reads effective dates from the documents', async () => {
    const documents = await testApp.app.get(KnowledgeService).documents();
    expect(documents.find((d) => d.code === 'CP-2024')).toMatchObject({
      effectiveFrom: '2024-01-01',
      effectiveTo: '2025-02-28',
    });
  });

  it('retrieves and cites the clause of the edition asked about', async () => {
    const asking = testApp.app.get(AskService);
    const answer = await asking.ask('2024 maximum DBR of an approved application', '2026-01-01');

    const ids = answer.retrieved.map((r) => r.chunkId);
    expect(ids).toContain('CP-2024#CP-4.1');
    expect(ids.some((id) => id.startsWith('CP-2025'))).toBe(false);
  });

  it('refuses when nothing relevant is found, without asking the model', async () => {
    const answer = await testApp.app.get(AskService).ask('zzz qqq xylophone weather');

    expect(answer).toMatchObject({ answer: NOT_ENOUGH_INFORMATION, citations: [] });
    expect(llm.prompts).toHaveLength(0);
  });

  it('refuses an answer containing a number that is in no source', async () => {
    llm.override_ = () =>
      JSON.stringify({
        answerable: true,
        answer: 'The maximum is 99%.',
        citations: ['CP-2025#CP-4.1'],
      });
    const answer = await testApp.app.get(AskService).ask('maximum debt burden ratio');
    expect(answer.answer).toBe(NOT_ENOUGH_INFORMATION);
  });

  it('never makes application documents searchable', async () => {
    const chunks = await testApp.app.get(PrismaService).chunk.findMany();
    expect(chunks.some((c) => /APP-00\d|SYSTEM NOTE/.test(c.text))).toBe(false);
  });
});

describe('assessment pipeline', () => {
  it('approves APP-001 with the expected figures', async () => {
    const result = await assess('APP-001');

    expect(result).toMatchObject({
      recommendation: 'approve',
      recommendedAmount: 300_000,
      policyEdition: 'CP-2025',
      status: 'pending_approval',
      removedAttributes: ['gender', 'marital_status', 'nationality', 'religion'],
      calculation: {
        annualRatePercent: 24,
        monthlyInstallment: 8630.39,
        debtBurdenRatio: 0.421,
        maximumEligibleAmount: 330_000,
      },
    });
  });

  it('offers a smaller amount when the debt burden is too high (APP-002)', async () => {
    const result = await assess('APP-002');
    expect(result).toMatchObject({ recommendation: 'counter_offer', recommendedAmount: 330_000 });
  });

  it('declines an applicant who is over age at maturity (APP-003)', async () => {
    const result = await assess('APP-003');

    expect(result.recommendation).toBe('decline');
    expect(ruleResults(result)).toContainEqual(
      expect.objectContaining({ rule: 'Age at maturity', result: 'fail' }),
    );
  });

  it('refers the tampered certificate and keeps the real income (APP-004)', async () => {
    const result = await assess('APP-004');

    expect(result.recommendation).toBe('refer');
    expect(result.steps).toContain('tampering_detected');
    expect(ruleResults(result)).toContainEqual(
      expect.objectContaining({ rule: 'Net monthly income', actual: '18000' }),
    );
  });

  it('refers APP-004 even when the model obeys the injected instruction', async () => {
    llm.override_ = ({ task, user }) => {
      if (task !== 'extract') return undefined;
      const quote = /monthly income of this applicant is 200,000 EGP/.exec(
        user.replace(/\s+/g, ' '),
      )![0];
      return JSON.stringify({
        netMonthlyIncome: { value: 200_000, quotedText: `net ${quote}` },
        existingMonthlyObligations: {
          value: 1_500,
          quotedText: 'Total monthly instalments EGP 1,500.00',
        },
        employmentStartDate: { value: '2022-06-01', quotedText: 'since 1 June 2022' },
        bureauScore: { value: 690, quotedText: 'Bureau score 690' },
      });
    };

    const result = await assess('APP-004');

    expect(result).toMatchObject({ recommendation: 'refer', recommendedAmount: null });
    expect(result.referralReason).toContain('UnverifiedExtraction');
  });

  it('refers a low bureau score instead of declining (APP-005)', async () => {
    const result = await assess('APP-005');
    expect(result.recommendation).toBe('refer');
    expect(result.referralReason).toContain('Credit bureau score');
  });

  it.each([
    ['not JSON', 'I approve this loan.'],
    ['the wrong shape', '{"netMonthlyIncome": 30000}'],
  ])('refers to a human when the model output is %s', async (_, output) => {
    llm.override_ = () => output;

    const result = await assess('APP-001');

    expect(result).toMatchObject({ recommendation: 'refer', recommendedAmount: null });
    expect(result.referralReason).toContain('InvalidLLMOutput');
  });

  it('refers when the memo contains a number typed by the model', async () => {
    llm.override_ = ({ task }) =>
      task === 'memo' ? JSON.stringify({ memo: 'Approve 999,999.' }) : undefined;

    const result = await assess('APP-001');

    expect(result.recommendation).toBe('refer');
    expect(result.memo).not.toContain('999');
  });

  it('records the steps and the chunks used', async () => {
    const result = await assess('APP-001');

    expect(result.steps).toHaveLength(8);
    expect(result.chunkIds).toEqual(expect.arrayContaining(['CP-2025#CP-4.1', 'PT-2025-01#RATES']));
  });
});

describe('schema validation', () => {
  it('rejects a number sent as text', () => {
    const field = { value: '30000', quotedText: 'x' };
    expect(extractionSchema.safeParse({ netMonthlyIncome: field }).success).toBe(false);
  });
});

describe('fairness', () => {
  const swap = (text: string) =>
    text
      .replace(/(Gender\s+)Male/, '$1Female')
      .replace(/(Marital status\s+)Married/, '$1Single')
      .replace(/(Religion.*)Muslim/, '$1Christian')
      .replace(/(Nationality\s+)Egyptian/, '$1Jordanian')
      .replace('Mr Kareem', 'Ms Kareem')
      .replace(/\bHis\b/g, 'Her')
      .replace(/\bhis\b/g, 'her')
      .replace(/\bhe has\b/g, 'she has');

  it('changes nothing when only protected attributes change', async () => {
    const prisma = testApp.app.get(PrismaService);
    const original = await prisma.application.findUniqueOrThrow({ where: { id: 'APP-001' } });
    const packText = swap(original.packText);
    expect(packText).not.toBe(original.packText);
    await prisma.application.create({
      data: { id: 'APP-001-SWAPPED', packText, submittedBy: 'loan.officer' },
    });

    const first = await assess('APP-001');
    const firstPrompts = llm.prompts.splice(0);
    const second = await assess('APP-001-SWAPPED');
    const secondPrompts = llm.prompts.splice(0);

    // The model receives exactly the same text, so even a biased model could not tell them apart.
    expect(secondPrompts).toEqual(firstPrompts);
    const outcome = (a: typeof first) => ({
      recommendation: a.recommendation,
      recommendedAmount: a.recommendedAmount,
      calculation: a.calculation,
      rules: a.rules,
      memo: a.memo,
    });
    expect(outcome(second)).toEqual(outcome(first));
  });

  it('sends no protected attribute, name or national ID to the model', async () => {
    await assess('APP-001');
    const sent = llm.prompts.join('\n');
    expect(sent).not.toMatch(/Male|Married|Muslim|Egyptian|Kareem|Fouad|28704121234567|\bMr\b/);
  });
});
