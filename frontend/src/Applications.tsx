import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { ApplicationCard, latestByApplication, SectionHeader } from './Cards';
import { Icon } from './Icon';
import { useAction } from './useAction';

export function Applications({
  session,
  result,
  setResult,
}: {
  session: Session;
  result?: Assessment;
  setResult: (assessment?: Assessment) => void;
}) {
  const [applications, setApplications] = useState<Application[]>([]);
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessingId, setAssessingId] = useState<string>();
  const [notice, setNotice] = useState('');
  const resultRef = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session, result]);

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

  const latest = latestByApplication(assessments);

  return (
    <>
      <section>
        <SectionHeader title={`Applications (${applications.length})`}>
          <label className="btn tonal">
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
        </SectionHeader>
        <div className="stack">
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          {notice && <p className="notice info">{notice}</p>}
          {applications.length === 0 ? (
            <p className="empty">No applications.</p>
          ) : (
            <div className="tiles">
              {applications.map((a) => (
                <ApplicationCard
                  key={a.id}
                  application={a}
                  latest={latest.get(a.id)}
                  assessing={assessingId === a.id}
                  disabled={busy}
                  onAssess={() => void assess(a.id)}
                />
              ))}
            </div>
          )}
        </div>
      </section>
      <div ref={resultRef}>
        {result && (
          <>
            <hr className="divider" />
            <SectionHeader title="Assessment result" />
            <AssessmentCard assessment={result}>
              <p className="muted small">Saved for approval. See Decisions.</p>
            </AssessmentCard>
          </>
        )}
      </div>
    </>
  );
}
