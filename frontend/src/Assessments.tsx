import { useEffect, useState } from 'react';
import { api, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { roleLabel } from './format';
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
      <section className="card">
        <div className="card-header">
          <div className="stack">
            <h2>Decisions</h2>
            <p className="muted small">
              {session.role === 'loan_officer'
                ? 'You can follow decisions here. Only credit officers can approve or reject.'
                : 'The server checks your authority limit and the four-eyes rule on every decision.'}
            </p>
          </div>
          <nav className="tabs" aria-label="Filter" style={{ flex: 'none' }}>
            {(Object.keys(FILTERS) as Filter[]).map((key) => (
              <button
                key={key}
                className="tab"
                aria-current={filter === key ? 'page' : undefined}
                onClick={() => setFilter(key)}
              >
                {FILTERS[key].label}
                {assessments && ` (${assessments.filter(FILTERS[key].test).length})`}
              </button>
            ))}
          </nav>
        </div>
      </section>
      {!assessments && <p className="card empty">Loading decisions…</p>}
      {assessments && shown.length === 0 && (
        <p className="card empty">Nothing here. Assess an application to create a decision.</p>
      )}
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
        {error && <p className="banner error">{error}</p>}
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
    <div className="stack">
      {ownWork && (
        <p className="banner info">
          You prepared this assessment, so another officer must approve it (four-eyes rule, PM-3).
        </p>
      )}
      {needsHigher && !ownWork && (
        <p className="banner info">
          This needs a {roleLabel(a.approvalRequiredFrom!)}. The server will refuse your approval.
        </p>
      )}
      <label>
        Comment {a.recommendation === 'refer' && '(a justification is required for referrals)'}
        <textarea value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <label>
        Clause not met (required to reject)
        <input
          type="text"
          list={`clauses-${a.id}`}
          placeholder="e.g. CP-3.5"
          value={clause}
          onChange={(e) => setClause(e.target.value)}
        />
        <datalist id={`clauses-${a.id}`}>
          {clauses.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </label>
      {error && (
        <p className="banner error" role="alert">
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
