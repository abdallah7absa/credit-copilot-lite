import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type Answer,
  type IngestionReport,
  type KnowledgeDocument,
  type Session,
} from './api';
import { Badge } from './format';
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
      <section className="card">
        <div className="stack">
          <h2>Ask about the credit policy</h2>
          <p className="muted small">
            Answers come only from the bank&apos;s policy documents, with their sources. If the
            documents do not answer, the assistant says so.
          </p>
        </div>
        <form className="ask-form" onSubmit={submit}>
          <input
            type="text"
            aria-label="Question"
            placeholder="Type a question about the policy…"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <button className="btn primary" disabled={asking.busy || question.trim().length < 3}>
            {asking.busy && <span className="spinner" aria-hidden />}
            Ask
          </button>
        </form>
        <div className="row">
          <span className="muted small">Try:</span>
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
          <p className="banner error" role="alert">
            {asking.error}
          </p>
        )}
        {asking.busy && <p className="muted">Searching the policy documents…</p>}
        {answer && <AnswerView question={asked} answer={answer} />}
      </section>
      <KnowledgeBase session={session} />
    </>
  );
}

function AnswerView({ question, answer }: { question: string; answer: Answer }) {
  return (
    <div className="stack" aria-live="polite">
      <p className="muted small">{question}</p>
      {answer.reason ? (
        <div className="banner warn">
          <strong>Not enough information.</strong> {answer.answer} Refer this question to a person.{' '}
          <span className="small">({answer.reason.replaceAll('_', ' ')})</span>
        </div>
      ) : (
        <>
          <p className="answer">{answer.answer}</p>
          <div className="row">
            <span className="muted small">Sources:</span>
            {answer.citations.map((c) => (
              <Badge key={c.chunkId} tone="info">
                {c.documentCode} · {c.clause} · page {c.page}
              </Badge>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function KnowledgeBase({ session }: { session: Session }) {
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
    <section className="card">
      <div className="card-header">
        <div className="stack">
          <h2>Knowledge base</h2>
          <p className="muted small">
            {documents.length} trusted policy documents. Customer applications are kept separately
            and are never searched.
          </p>
        </div>
        {session.role !== 'loan_officer' && (
          <button className="btn" onClick={() => void ingest()} disabled={busy}>
            {busy && <span className="spinner" aria-hidden />}
            Ingest policy documents
          </button>
        )}
      </div>
      {error && <p className="banner error">{error}</p>}
      {reports.length > 0 && (
        <p className={`banner ${failed.length ? 'error' : 'info'}`}>
          {reports.length - failed.length} of {reports.length} documents processed (
          {reports.filter((r) => r.status === 'unchanged').length} unchanged).
          {failed.map((r) => ` ${r.fileName}: ${r.error}.`)}
        </p>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Document</th>
              <th>File</th>
              <th>In force</th>
              <th>Status</th>
              <th>Chunks</th>
            </tr>
          </thead>
          <tbody>
            {documents.map((d) => (
              <tr key={d.code}>
                <td>
                  <strong>{d.code}</strong>
                </td>
                <td className="muted">{d.fileName}</td>
                <td className="num">
                  {d.effectiveFrom} → {d.effectiveTo ?? 'now'}
                </td>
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
    </section>
  );
}
