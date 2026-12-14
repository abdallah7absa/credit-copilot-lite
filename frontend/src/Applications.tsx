import { useEffect, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { useAction } from './useAction';

export function Applications({ session }: { session: Session }) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [result, setResult] = useState<Assessment>();
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
  }, [session]);

  const upload = (file: File) =>
    run(async () => {
      const body = new FormData();
      body.append('file', file);
      await api('applications', session, body);
      setApplications(await api('applications', session));
    });

  const assess = (id: string) =>
    run(async () => {
      setResult(undefined);
      setResult(await api(`applications/${id}/assess`, session, undefined, 'POST'));
    });

  return (
    <>
      <h2>Applications</h2>
      <label>
        Upload a pack (PDF):{' '}
        <input
          type="file"
          accept="application/pdf"
          disabled={busy}
          onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <table>
        <thead>
          <tr>
            <th>Application</th>
            <th>Date</th>
            <th>Amount (EGP)</th>
            <th>Months</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {applications.map((a) => (
            <tr key={a.id}>
              <td>{a.id}</td>
              <td>{a.applicationDate}</td>
              <td>{a.requestedAmount.toLocaleString('en-US')}</td>
              <td>{a.tenorMonths}</td>
              <td>
                <button onClick={() => void assess(a.id)} disabled={busy}>
                  Assess
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {busy && <p>Working…</p>}
      {result && <AssessmentCard assessment={result} />}
    </>
  );
}
