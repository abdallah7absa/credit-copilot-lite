import { useEffect, useState } from 'react';
import { api, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { SectionHeader } from './Cards';
import { roleLabel } from './format';
import { Icon } from './Icon';
import { AssessmentCardSkeleton, Loading } from './Skeleton';
import { useAction } from './useAction';

const FILTERS = {
  pending: { label: 'Pending', test: (a: Assessment) => a.status === 'pending_approval' },
  decided: { label: 'Decided', test: (a: Assessment) => a.status !== 'pending_approval' },
  all: { label: 'All', test: () => true },
};

type Filter = keyof typeof FILTERS;

export function Assessments({ session }: { session: Session }) {
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [filter, setFilter] = useState<Filter>('pending');

  const load = async () => setAssessments(await api('assessments', session));

  useEffect(() => {
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session]);

  const shown = (assessments ?? []).filter(FILTERS[filter].test);

  return (
    <>
      <section>
        <SectionHeader title="Decisions">
          <div className="filter" role="group" aria-label="Filter">
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {filter === key && <Icon name="check" size={18} />}
                {FILTERS[key].label}
                {assessments && ` (${assessments.filter(FILTERS[key].test).length})`}
              </button>
            ))}
          </div>
        </SectionHeader>
        {session.role === 'loan_officer' && (
          <p className="notice info">Read only. Approval requires a credit officer.</p>
        )}
      </section>
      {!assessments && (
        <Loading count={2}>
          <AssessmentCardSkeleton />
        </Loading>
      )}
      {assessments && shown.length === 0 && <p className="empty">No assessments.</p>}
      {shown.map((a) => (
        <AssessmentCard key={a.id} assessment={a}>
          {session.role !== 'loan_officer' && (
            <Decide session={session} assessment={a} onDone={load} />
          )}
        </AssessmentCard>
      ))}
    </>
  );
}

function Decide({
  session,
  assessment: a,
  onDone,
}: {
  session: Session;
  assessment: Assessment;
  onDone: () => Promise<void>;
}) {
  const [comment, setComment] = useState('');
  const [clause, setClause] = useState('');
  const { busy, error, run } = useAction();

  const send = (action: string, body?: object) =>
    run(async () => {
      await api(`assessments/${a.id}/${action}`, session, body, 'POST');
      await onDone();
    });

  if (a.status === 'approved') {
    return (
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => void send('issue')}>
          Issue offer
        </button>
        {error && <p className="notice error">{error}</p>}
      </div>
    );
  }
  if (a.status !== 'pending_approval') return null;

  const ownWork = a.preparedBy === session.username;
  const clauses = [
    ...new Set(a.rules.filter((r) => r.result !== 'pass').map((r) => r.citation.clause)),
  ];
  const needsHigher =
    a.approvalRequiredFrom === 'senior_credit_officer' && session.role === 'credit_officer';

  return (
    <div className="stack decide">
      {ownWork && (
        <p className="notice info">Prepared by you. Another officer must approve (PM-3).</p>
      )}
      {needsHigher && !ownWork && (
        <p className="notice info">
          Above your authority. Requires a {roleLabel(a.approvalRequiredFrom!)} (PM-2).
        </p>
      )}
      <div className="form-grid">
        <label>
          Comment{a.recommendation === 'refer' && ' (justification required)'}
          <textarea value={comment} onChange={(e) => setComment(e.target.value)} />
        </label>
        <label>
          Clause not met (for rejection)
          <input
            type="text"
            className="code"
            list={`clauses-${a.id}`}
            placeholder="CP-3.5"
            value={clause}
            onChange={(e) => setClause(e.target.value)}
          />
          <datalist id={`clauses-${a.id}`}>
            {clauses.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button
          className="btn primary"
          disabled={busy || ownWork || a.recommendedAmount === null}
          onClick={() => void send('approve', { comment })}
        >
          Approve
        </button>
        <button
          className="btn danger"
          disabled={busy || !clause.trim() || comment.trim().length < 3}
          onClick={() => void send('reject', { comment, clause })}
        >
          Reject
        </button>
      </div>
    </div>
  );
}
