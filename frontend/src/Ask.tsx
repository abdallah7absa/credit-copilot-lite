import { useEffect, useState, type FormEvent } from 'react';
import {
  api,
  type Answer,
  type IngestionReport,
  type KnowledgeDocument,
  type Session,
} from './api';
import { useAction } from './useAction';

export function Ask({ session }: { session: Session }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<Answer>();
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [reports, setReports] = useState<IngestionReport[]>([]);
  const { busy, error, run } = useAction();

  const loadDocuments = async () => setDocuments(await api('documents', session));

  useEffect(() => {
    void api<KnowledgeDocument[]>('documents', session).then(setDocuments);
  }, [session]);

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => setAnswer(await api('ask', session, { question })));
  }

  const ingest = () =>
    run(async () => {
      setReports(await api('documents/ingest', session, undefined, 'POST'));
      await loadDocuments();
    });

  return (
    <>
      <h2>Ask about the policy</h2>
      <form onSubmit={submit}>
        <input
          type="text"
          placeholder="What is the maximum debt burden ratio?"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button disabled={busy || question.trim().length < 3}>Ask</button>
      </form>
      {error && <p className="error">{error}</p>}
      {answer && (
        <article>
          <p>{answer.answer}</p>
          {answer.citations.length > 0 && (
            <ul>
              {answer.citations.map((c) => (
                <li key={c.chunkId}>
                  {c.documentCode}, clause {c.clause}, page {c.page}
                </li>
              ))}
            </ul>
          )}
          {answer.reason && <small>Refused: {answer.reason}. Refer to a human.</small>}
        </article>
      )}

      <h2>Knowledge base</h2>
      {session.role !== 'loan_officer' && (
        <button onClick={() => void ingest()} disabled={busy}>
          Ingest policy documents
        </button>
      )}
      {reports.map((r) => (
        <div key={r.fileName} className={r.error ? 'error' : ''}>
          {r.fileName}: {r.status} {r.error}
        </div>
      ))}
      <table>
        <thead>
          <tr>
            <th>Document</th>
            <th>In force</th>
            <th>Chunks</th>
          </tr>
        </thead>
        <tbody>
          {documents.map((d) => (
            <tr key={d.code}>
              <td>{d.code}</td>
              <td>
                {d.effectiveFrom} to {d.effectiveTo ?? 'now'}
              </td>
              <td>{d.chunkCount}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
