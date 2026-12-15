import { useEffect, useState } from 'react';
import { api, type Application, type Assessment, type Session } from './api';
import {
  ApplicationCard,
  EmptyState,
  latestByApplication,
  PageHeader,
  PendingCard,
  SectionHeader,
  StatCard,
} from './Cards';
import { formatDate, ROLE_LABELS } from './format';
import { ApplicationCardSkeleton, Loading, PendingCardSkeleton } from './Skeleton';
import { useAction } from './useAction';

export function Home({
  session,
  onOpen,
  onAssessed,
}: {
  session: Session;
  onOpen: (page: 'Applications' | 'Decisions') => void;
  onAssessed: (assessment: Assessment) => void;
}) {
  const [applications, setApplications] = useState<Application[]>();
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [assessingId, setAssessingId] = useState<string>();
  const { busy, error, run } = useAction();

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session]);

  const latest = latestByApplication(assessments ?? []);
  const pending = (assessments ?? []).filter((a) => a.status === 'pending_approval');
  const count = (test: (a: Assessment) => boolean) => assessments?.filter(test).length;

  const assess = (id: string) =>
    run(async () => {
      setAssessingId(id);
      try {
        onAssessed(await api(`applications/${id}/assess`, session, undefined, 'POST'));
      } finally {
        setAssessingId(undefined);
      }
    });

  return (
    <>
      <PageHeader
        title={`Welcome back, ${session.username}`}
        subtitle={`${ROLE_LABELS[session.role]} · ${formatDate(new Date().toISOString())}`}
      />
      <div className="stats">
        <StatCard
          icon="folder"
          label="Applications"
          value={applications?.length}
          tone="info"
          onClick={() => onOpen('Applications')}
        />
        <StatCard
          icon="bell"
          label="Awaiting decision"
          value={assessments && pending.length}
          tone="warn"
          onClick={() => onOpen('Decisions')}
        />
        <StatCard
          icon="checkCircle"
          label="Approved or issued"
          value={count((a) => a.status === 'approved' || a.status === 'issued')}
          tone="ok"
          onClick={() => onOpen('Decisions')}
        />
        <StatCard
          icon="error"
          label="Rejected"
          value={count((a) => a.status === 'rejected')}
          tone="bad"
          onClick={() => onOpen('Decisions')}
        />
      </div>

      <section>
        <SectionHeader
          title="Recent applications"
          action="View all"
          onAction={() => onOpen('Applications')}
        />
        {error && <p className="notice error">{error}</p>}
        <div className="tiles">
          {!applications && (
            <Loading count={3}>
              <ApplicationCardSkeleton />
            </Loading>
          )}
          {applications?.slice(0, 3).map((a) => (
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
      </section>

      <section>
        <SectionHeader
          title="Awaiting decision"
          action="View all"
          onAction={() => onOpen('Decisions')}
        />
        {!assessments ? (
          <div className="tiles wide">
            <Loading count={2}>
              <PendingCardSkeleton />
            </Loading>
          </div>
        ) : pending.length === 0 ? (
          <EmptyState icon="checkCircle" title="All caught up">
            Nothing is waiting for a decision.
          </EmptyState>
        ) : (
          <div className="tiles wide">
            {pending.slice(0, 4).map((a) => (
              <PendingCard key={a.id} assessment={a} onReview={() => onOpen('Decisions')} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
