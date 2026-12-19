import type { Completion, CompletionRequest } from '../src/application/ports.js';
import { LlmUnavailable } from '../src/domain/errors.js';
import { FakeLlm } from '../src/infrastructure/llm/fake-llm.js';
import { call, login, seed, startTestApp, type TestApp } from './helpers/test-app.js';

/** The fake model, with switches for an outage, a slow reply and a different embedding size. */
class ControllableLlm extends FakeLlm {
  outage = false;
  delayMs = 0;
  queryDimensions?: number;

  override async complete(request: CompletionRequest): Promise<Completion> {
    if (this.delayMs) await new Promise((done) => setTimeout(done, this.delayMs));
    if (this.outage) throw new LlmUnavailable('Gemini answered 503');
    return super.complete(request);
  }

  override async embed(texts: string[], kind?: 'document' | 'query'): Promise<number[][]> {
    const vectors = await super.embed(texts);
    if (kind === 'query' && this.queryDimensions) {
      return vectors.map(() => new Array<number>(this.queryDimensions!).fill(0.1));
    }
    return vectors;
  }
}

const llm = new ControllableLlm();
let testApp: TestApp;
let loan: string;
let credit: string;
let senior: string;

beforeAll(async () => {
  testApp = await startTestApp(llm);
  await seed(testApp);
  [loan, credit, senior] = await Promise.all(
    ['loan.officer', 'credit.officer', 'senior.officer'].map((user) => login(testApp, user)),
  );
});
afterAll(() => testApp.close());
afterEach(() => {
  llm.outage = false;
  llm.delayMs = 0;
  llm.queryDimensions = undefined;
});

const assess = (id: string) =>
  call(testApp, `applications/${id}/assess`, { token: loan, method: 'POST' });
const assessments = async () =>
  (await call(testApp, 'assessments', { token: loan })).body as {
    id: string;
    applicationId: string;
    status: string;
  }[];

describe('AI failures never become a decision about a customer', () => {
  it('saves nothing when the AI service is down, and says to try again', async () => {
    const before = (await assessments()).length;
    llm.outage = true;
    const response = await assess('APP-002');
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('llm_unavailable');
    expect((await assessments()).length).toBe(before);
  });

  it('explains a policy index built with another embedding model instead of crashing', async () => {
    llm.queryDimensions = 768;
    const response = await call(testApp, 'ask', {
      token: loan,
      body: { question: 'What is the maximum debt burden ratio?' },
    });
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('index_mismatch');
  });
});

describe('one application, one live assessment, at most one offer', () => {
  it('refuses a second assessment of the same application while the first runs', async () => {
    llm.delayMs = 300;
    const [first, second] = await Promise.all([assess('APP-004'), assess('APP-004')]);
    expect([first.status, second.status].sort()).toEqual([200, 409]);
    const refused = first.status === 409 ? first : second;
    expect(refused.body.error).toBe('assessment_in_progress');
  });

  it('supersedes the older pending assessment when the application is assessed again', async () => {
    const older = (await assess('APP-005')).body;
    const newer = (await assess('APP-005')).body;
    const list = await assessments();
    expect(list.find((a) => a.id === older.id)?.status).toBe('superseded');
    expect(list.find((a) => a.id === newer.id)?.status).toBe('pending_approval');

    const approveOld = await call(testApp, `assessments/${older.id}/approve`, {
      token: senior,
      body: { comment: 'Checked' },
    });
    expect(approveOld.status).toBe(409);
  });

  it('does not assess an application again once it has an approved offer', async () => {
    const pending = (await assess('APP-005')).body;
    const approved = await call(testApp, `assessments/${pending.id}/approve`, {
      token: senior,
      body: { comment: 'Checked' },
    });
    expect(approved.body.status).toBe('approved');
    const again = await assess('APP-005');
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('invalid_status_change');
  });

  it('lets only one of two officers decide the same assessment', async () => {
    const pending = (await assess('APP-003')).body;
    const body = { comment: 'Fails the score rule', clause: pending.rules[0].citation.clause };
    const [a, b] = await Promise.all([
      call(testApp, `assessments/${pending.id}/reject`, { token: credit, body }),
      call(testApp, `assessments/${pending.id}/reject`, { token: senior, body }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
  });
});

describe('a rejection cites a clause the assessment checked', () => {
  it('refuses a well-formed clause that this assessment never checked', async () => {
    const pending = (await assess('APP-002')).body;
    const response = await call(testApp, `assessments/${pending.id}/reject`, {
      token: credit,
      body: { comment: 'Not eligible', clause: 'CP-99.9' },
    });
    expect(response.status).toBe(400);
    expect(response.body.message).toContain('was not checked');
  });
});
