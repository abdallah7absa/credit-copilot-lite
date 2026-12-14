import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type Answer,
  type IngestionReport,
  type KnowledgeDocument,
  type Session,
} from './api';
import { Badge } from './format';
import { Icon } from './Icon';
import { useAction } from './useAction';

const EXAMPLES = [
  'What is the maximum debt burden ratio?',
  'What was the maximum debt burden ratio under the 2024 policy?',
  'Up to what amount may a Credit Officer approve?',
  "What is the bank's policy on crypto-backed loans?",
];

const today = new Date().toISOString().slice(0, 10);

export function Ask({ session }: { session: Session }) {
  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [answer, setAnswer] = useState<Answer>();
  const asking = useAction();

  function ask(text: string) {
    setQuestion(text);
    void asking.run(async () => {
      setAnswer(undefined);
      setAsked(text);
      setAnswer(await api('ask', session, { question: text }));
    });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    ask(question.trim());
  }

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>Policy question</h2>
          <span className="muted small">Answers cite the policy documents</span>
        </div>
        <div className="panel-body">
          <form className="search-bar" onSubmit={submit}>
            <Icon name="search" size={22} />
            <input
              type="text"
              aria-label="Question"
              placeholder="e.g. What is the minimum net monthly income?"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
            />
            <button className="btn primary" disabled={asking.busy || question.trim().length < 3}>
              {asking.busy && <span className="spinner" aria-hidden />}
              Search
            </button>
          </form>
          <div className="examples">
            <span className="muted small">Examples</span>
            {EXAMPLES.map((example) => (
              <button
                key={example}
                className="chip"
                disabled={asking.busy}
                onClick={() => ask(example)}
              >
                {example}
              </button>
            ))}
          </div>
          {asking.error && (
            <p className="notice error" role="alert">
              {asking.error}
            </p>
          )}
          {asking.busy && <p className="muted small">Searching…</p>}
          {answer && <AnswerView question={asked} answer={answer} />}
        </div>
      </section>
      <PolicyDocuments session={session} />
    </>
  );
}

function AnswerView({ question, answer }: { question: string; answer: Answer }) {
  return (
    <div className="stack" aria-live="polite">
      <p className="muted small">Q: {question}</p>
      {answer.reason ? (
        <p className="notice warn">
          No answer in the policy documents. Refer the question to a credit officer.{' '}
          <span className="code">[{answer.reason}]</span>
        </p>
      ) : (
        <>
          <p className="answer">{answer.answer}</p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Clause</th>
                  <th className="num">Page</th>
                </tr>
              </thead>
              <tbody>
                {answer.citations.map((c) => (
                  <tr key={c.chunkId}>
                    <td className="code">{c.documentCode}</td>
                    <td className="code">{c.clause}</td>
                    <td className="num">{c.page}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function PolicyDocuments({ session }: { session: Session }) {
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [reports, setReports] = useState<IngestionReport[]>([]);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<KnowledgeDocument[]>('documents', session).then(setDocuments);
  }, [session]);

  const ingest = () =>
    run(async () => {
      setReports(await api('documents/ingest', session, undefined, 'POST'));
      setDocuments(await api('documents', session));
    });

  const failed = reports.filter((r) => r.status === 'failed');

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Policy documents ({documents.length})</h2>
        {session.role !== 'loan_officer' && (
          <button className="btn tonal small" onClick={() => void ingest()} disabled={busy}>
            {busy ? <span className="spinner" aria-hidden /> : <Icon name="refresh" size={18} />}
            Re-ingest
          </button>
        )}
      </div>
      <div className="panel-body">
        {error && <p className="notice error">{error}</p>}
        {reports.length > 0 && (
          <p className={`notice ${failed.length ? 'error' : 'info'}`}>
            Ingestion: {reports.length - failed.length}/{reports.length} succeeded,{' '}
            {reports.filter((r) => r.status === 'unchanged').length} unchanged.
            {failed.map((r) => ` ${r.fileName}: ${r.error}.`)}
          </p>
        )}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Code</th>
                <th>File</th>
                <th>Effective from</th>
                <th>Effective to</th>
                <th>Status</th>
                <th className="num">Chunks</th>
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.code}>
                  <td className="code">{d.code}</td>
                  <td>{d.fileName}</td>
                  <td>{d.effectiveFrom}</td>
                  <td>{d.effectiveTo ?? '—'}</td>
                  <td>
                    {d.effectiveTo && d.effectiveTo < today ? (
                      <Badge tone="neutral">Superseded</Badge>
                    ) : (
                      <Badge tone="ok">In force</Badge>
                    )}
                  </td>
                  <td className="num">{d.chunkCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
