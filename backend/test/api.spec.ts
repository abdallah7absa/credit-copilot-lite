import { call, login, seed, startTestApp, type TestApp } from './helpers/test-app.js';

let testApp: TestApp;
let loan: string;
let credit: string;
let senior: string;

beforeAll(async () => {
  testApp = await startTestApp();
  await seed(testApp);
  [loan, credit, senior] = await Promise.all(
    ['loan.officer', 'credit.officer', 'senior.officer'].map((user) => login(testApp, user)),
  );
});
afterAll(() => testApp.close());

const assess = async (id: string) =>
  (await call(testApp, `applications/${id}/assess`, { token: loan, method: 'POST' })).body;

const approve = (id: string, token: string) =>
  call(testApp, `assessments/${id}/approve`, { token, body: { comment: 'Checked' } });

describe('access and approval over HTTP', () => {
  it('needs a login', async () => {
    expect((await call(testApp, 'documents')).status).toBe(401);
  });

  it('does not let a Loan Officer approve', async () => {
    const assessment = await assess('APP-001');
    expect((await approve(assessment.id, loan)).status).toBe(403);
  });

  it('rejects a Credit Officer above the limit, then accepts a Senior one', async () => {
    const assessment = await assess('APP-001');

    expect(assessment.approvalRequiredFrom).toBe('senior_credit_officer');

    const tooHigh = await approve(assessment.id, credit);
    expect(tooHigh.status).toBe(403);
    expect(tooHigh.body.error).toBe('authority_limit_exceeded');

    const early = await call(testApp, `assessments/${assessment.id}/issue`, {
      token: senior,
      method: 'POST',
    });
    expect(early.status).toBe(409);

    expect((await approve(assessment.id, senior)).body.status).toBe('approved');
    const issued = await call(testApp, `assessments/${assessment.id}/issue`, {
      token: senior,
      method: 'POST',
    });
    expect(issued.body).toMatchObject({ status: 'issued', decidedBy: 'senior.officer' });
  });

  it('requires a clause to reject', async () => {
    const assessment = await assess('APP-003');
    const reject = (body: object) =>
      call(testApp, `assessments/${assessment.id}/reject`, { token: credit, body });

    expect((await reject({ comment: 'Too old' })).status).toBe(400);
    const done = await reject({ comment: 'Over age at maturity', clause: 'CP-3.5' });
    expect(done.body).toMatchObject({ status: 'rejected', decisionClause: 'CP-3.5' });
  });

  it('rejects an upload that is not a PDF', async () => {
    const form = new FormData();
    form.append('file', new Blob(['hello'], { type: 'application/pdf' }), 'x.pdf');
    const response = await fetch(`${testApp.url}/api/applications`, {
      method: 'POST',
      headers: { authorization: `Bearer ${loan}` },
      body: form,
    });
    expect(response.status).toBe(400);
  });
});
