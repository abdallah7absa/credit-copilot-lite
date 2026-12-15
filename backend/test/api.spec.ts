import { AuthService } from '../src/application/auth.service.js';
import { call, login, PASSWORD, seed, startTestApp, type TestApp } from './helpers/test-app.js';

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

describe('sign-in security', () => {
  const signIn = (username: string, password: string) =>
    call(testApp, 'auth/login', { body: { username, password } });

  it('gives the same answer for an unknown user and a wrong password', async () => {
    const unknown = await signIn('nobody.here', 'whatever-password');
    const wrong = await signIn('loan.officer', 'not-the-password');
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('locks a username after five failures, even for the right password', async () => {
    await testApp.app.get(AuthService).saveUser('locked.user', PASSWORD, 'loan_officer');
    for (const left of ['4 attempts', '3 attempts', '2 attempts', '1 attempt']) {
      const wrong = await signIn('locked.user', 'wrong-password');
      expect(wrong.status).toBe(401);
      expect(wrong.body.message).toBe(
        `Wrong username or password. ${left} left before sign-in is locked for 15 minutes.`,
      );
    }
    // The fifth failure locks the username and says so at once.
    const fifth = await signIn('locked.user', 'wrong-password');
    expect(fifth.status).toBe(429);
    expect(fifth.body.message).toBe('Too many failed sign-in attempts. Try again in 15 minutes.');

    const locked = await signIn('locked.user', PASSWORD);
    expect(locked.status).toBe(429);
    expect(locked.body.error).toBe('too_many_login_attempts');
    expect(locked.body.token).toBeUndefined();

    // Other accounts are not affected.
    expect((await signIn('loan.officer', PASSWORD)).status).toBe(201);
  });

  it('refuses a username with characters that could forge a log line', async () => {
    expect((await signIn('loan.officer\nfake entry', PASSWORD)).status).toBe(400);
  });

  it('refuses a token whose header picks another algorithm', async () => {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const forged = `${part({ alg: 'none', typ: 'JWT' })}.${part({
      username: 'intruder',
      role: 'senior_credit_officer',
    })}.`;
    expect((await call(testApp, 'documents', { token: forged })).status).toBe(401);
  });

  it('tells browsers not to store answers or frame the app', async () => {
    const response = await fetch(`${testApp.url}/api/documents`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-frame-options')).toBe('DENY');
  });
});
