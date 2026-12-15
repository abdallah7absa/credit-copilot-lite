import { useEffect, useRef, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import {
  ApplicationCard,
  EmptyState,
  latestByApplication,
  PageHeader,
  RECOMMENDATIONS,
  SectionHeader,
} from './Cards';
import { Icon } from './Icon';
import { ApplicationCardSkeleton, AssessmentCardSkeleton, Loading } from './Skeleton';
import { useToast } from './Toast';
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
  const [applications, setApplications] = useState<Application[]>();
  const [assessments, setAssessments] = useState<Assessment[]>([]);
  const [assessingId, setAssessingId] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const resultRef = useRef<HTMLDivElement>(null);
  const { busy, error, run } = useAction();
  const toast = useToast();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session, result]);

  useEffect(() => {
    if (result || assessingId) {
      resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [result, assessingId]);

  const upload = (file: File) =>
    run(async () => {
      const body = new FormData();
      body.append('file', file);
      const { id } = await api<{ id: string }>('applications', session, body);
      setApplications(await api('applications', session));
      toast(`${id} uploaded. You can assess it now.`);
    });

  const assess = (id: string) =>
    run(async () => {
      setAssessingId(id);
      setResult(undefined);
      try {
        const assessment = await api<Assessment>(
          `applications/${id}/assess`,
          session,
          undefined,
          'POST',
        );
        setResult(assessment);
        const label = RECOMMENDATIONS[assessment.recommendation]?.label ?? 'done';
        toast(`${id} assessed: ${label}. Saved for approval.`);
      } finally {
        setAssessingId(undefined);
      }
    });

  const latest = latestByApplication(assessments);
  const fileInput = (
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
  );

  return (
    <>
      <PageHeader
        title="Applications"
        subtitle={
          applications
            ? `${applications.length} loan applications. Assess one to get a recommendation and a credit memo.`
            : 'Loan applications received from customers.'
        }
      >
        <label className="btn tonal">
          <Icon name="upload" size={18} />
          Upload PDF
          {fileInput}
        </label>
      </PageHeader>
      <section className="stack">
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {!applications ? (
          <div className="tiles">
            <Loading count={5}>
              <ApplicationCardSkeleton />
            </Loading>
          </div>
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
            <label
              className={`dropzone${dragging ? ' active' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files[0];
                if (file) void upload(file);
              }}
            >
              <Icon name="upload" size={28} />
              <strong>Add an application</strong>
              <small>Drop a PDF here or click to choose one · up to 2 MB</small>
              {fileInput}
            </label>
          </div>
        )}
        {applications?.length === 0 && (
          <EmptyState icon="folder" title="No applications yet">
            Upload an application pack as a PDF to start.
          </EmptyState>
        )}
      </section>
      <div ref={resultRef} className="scroll-target">
        {(result || assessingId) && (
          <section>
            <SectionHeader title="Assessment result" />
            {result ? (
              <AssessmentCard assessment={result}>
                <p className="muted small">
                  Saved with status Pending. An authorised officer decides on the Decisions page.
                </p>
              </AssessmentCard>
            ) : (
              <Loading count={1}>
                <AssessmentCardSkeleton />
              </Loading>
            )}
          </section>
        )}
      </div>
    </>
  );
}
