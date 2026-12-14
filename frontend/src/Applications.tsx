import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { money } from './format';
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
      setNotice(`Application ${id} uploaded.`);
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
      <section className="card">
        <div className="card-header">
          <div className="stack">
            <h2>Applications</h2>
            <p className="muted small">
              Assessing runs the fixed pipeline: protected attributes are removed, the policy
              edition is chosen by date, figures are extracted and verified, and code applies every
              rule.
            </p>
          </div>
          <label className="btn">
            Upload pack (PDF)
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
        {error && (
          <p className="banner error" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="banner info">{notice}</p>}
        {applications.length === 0 ? (
          <p className="empty">No applications yet. Upload a pack or run the seed command.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Application</th>
                  <th>Received</th>
                  <th>Amount (EGP)</th>
                  <th>Tenor</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.id}</strong>
                    </td>
                    <td className="num">{a.applicationDate}</td>
                    <td className="num">{money(a.requestedAmount)}</td>
                    <td className="num">{a.tenorMonths} months</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        className="btn small primary"
                        onClick={() => void assess(a.id)}
                        disabled={busy}
                      >
                        {assessingId === a.id && <span className="spinner" aria-hidden />}
                        {assessingId === a.id ? 'Assessing…' : 'Assess'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <div ref={resultRef}>
        {result && (
          <AssessmentCard assessment={result}>
            <p className="muted small">
              Saved as pending. A credit officer decides it under <strong>Decisions</strong>.
            </p>
          </AssessmentCard>
        )}
      </div>
    </>
  );
}
