import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { money } from './format';
import { Icon } from './Icon';
import { useAction } from './useAction';

export function Applications({ session }: { session: Session }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [assessingId, setAssessingId] = useState<string>();
  const [result, setResult] = useState<Assessment>();
  const [notice, setNotice] = useState('');
  const resultRef = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
  }, [session]);

  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [result]);

  const upload = (file: File) =>
    run(async () => {
      setNotice('');
      const body = new FormData();
      body.append('file', file);
      const { id } = await api<{ id: string }>('applications', session, body);
      setApplications(await api('applications', session));
      setNotice(`${id} uploaded.`);
    });

  const assess = (id: string) =>
    run(async () => {
      setAssessingId(id);
      setResult(undefined);
      try {
        setResult(await api(`applications/${id}/assess`, session, undefined, 'POST'));
      } finally {
        setAssessingId(undefined);
      }
    });

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <h2>Applications ({applications.length})</h2>
          <label className="btn tonal small">
            <Icon name="upload" size={18} />
            Upload PDF
            <input
              type="file"
              accept="application/pdf"
              hidden
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
          </label>
        </div>
        <div className="panel-body">
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          {notice && <p className="notice info">{notice}</p>}
          {applications.length === 0 ? (
            <p className="empty">No applications.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Received</th>
                    <th className="num">Amount (EGP)</th>
                    <th className="num">Tenor (months)</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {applications.map((a) => (
                    <tr key={a.id}>
                      <td className="code">{a.id}</td>
                      <td>{a.applicationDate}</td>
                      <td className="num">{money(a.requestedAmount)}</td>
                      <td className="num">{a.tenorMonths}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          className="btn small"
                          onClick={() => void assess(a.id)}
                          disabled={busy}
                        >
                          {assessingId === a.id && <span className="spinner" aria-hidden />}
                          {assessingId === a.id ? 'Assessing' : 'Assess'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      <div ref={resultRef}>
        {result && (
          <AssessmentCard assessment={result}>
            <p className="muted small">Saved for approval. See Decisions.</p>
          </AssessmentCard>
        )}
      </div>
    </>
  );
}
