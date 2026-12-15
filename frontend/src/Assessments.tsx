import { useEffect, useState } from 'react';
import { api, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { EmptyState, PageHeader, RECOMMENDATIONS } from './Cards';
import { ConfirmDialog } from './ConfirmDialog';
import { money, roleLabel } from './format';
import { Icon } from './Icon';
import { AssessmentCardSkeleton, Loading } from './Skeleton';
import { useToast } from './Toast';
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
  const [search, setSearch] = useState('');

  const load = async () => setAssessments(await api('assessments', session));

  useEffect(() => {
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session]);

  const term = search.trim().toLowerCase();
  const shown = (assessments ?? [])
    .filter(FILTERS[filter].test)
    .filter((a) => !term || `${a.applicationId} ${a.preparedBy}`.toLowerCase().includes(term));

  return (
    <>
      <PageHeader
        title="Decisions"
        subtitle={
          session.role === 'loan_officer'
            ? 'Assessments and their outcome. Approving needs a credit officer.'
            : 'Review each assessment, then approve or reject it within your authority.'
        }
      />
      <div className="toolbar">
        <div className="filter" role="group" aria-label="Filter">
          {(Object.keys(FILTERS) as Filter[]).map((key) => (
            <button key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {filter === key && <Icon name="check" size={18} />}
              {FILTERS[key].label}
              {assessments && ` (${assessments.filter(FILTERS[key].test).length})`}
            </button>
          ))}
        </div>
        <label className="search">
          <Icon name="search" size={20} />
          <input
            type="search"
            placeholder="Search by application or officer"
            aria-label="Search assessments"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      {!assessments && (
        <Loading count={2}>
          <AssessmentCardSkeleton />
        </Loading>
      )}
      {assessments && shown.length === 0 && (
        <EmptyState
          icon={term ? 'search' : 'checkCircle'}
          title={term ? 'No matching assessments' : 'Nothing here'}
        >
          {term
            ? `No assessment matches “${search.trim()}”.`
            : filter === 'pending'
              ? 'Nothing is waiting for a decision. Assess an application to add one.'
              : 'Assessments appear here after an application is assessed.'}
        </EmptyState>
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

type Action = 'approve' | 'reject' | 'issue';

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
  const [confirming, setConfirming] = useState<Action>();
  const { busy, error, run } = useAction();
  const toast = useToast();

  const amount = a.recommendedAmount === null ? null : `EGP ${money(a.recommendedAmount)}`;
  const recommendation = RECOMMENDATIONS[a.recommendation]?.label ?? a.recommendation;

  const send = (action: Action) =>
    run(async () => {
      const body =
        action === 'approve' ? { comment } : action === 'reject' ? { comment, clause } : undefined;
      try {
        await api(`assessments/${a.id}/${action}`, session, body, 'POST');
      } finally {
        setConfirming(undefined);
      }
      const done = { approve: 'approved', reject: 'rejected', issue: 'offer issued' }[action];
      toast(`${a.applicationId} ${done}.`);
      await onDone();
    });

  const dialogs: Record<Action, { title: string; label: string; tone: 'primary' | 'danger' }> = {
    approve: { title: `Approve ${a.applicationId}?`, label: 'Approve', tone: 'primary' },
    reject: { title: `Reject ${a.applicationId}?`, label: 'Reject', tone: 'danger' },
    issue: {
      title: `Issue the offer for ${a.applicationId}?`,
      label: 'Issue offer',
      tone: 'primary',
    },
  };

  const dialog = confirming && (
    <ConfirmDialog
      open
      title={dialogs[confirming].title}
      confirmLabel={dialogs[confirming].label}
      tone={dialogs[confirming].tone}
      busy={busy}
      onConfirm={() => void send(confirming)}
      onCancel={() => setConfirming(undefined)}
    >
      <dl className="summary">
        <dt>Recommendation</dt>
        <dd>{recommendation}</dd>
        <dt>Amount</dt>
        <dd>{amount ?? 'None'}</dd>
        {confirming === 'reject' && (
          <>
            <dt>Clause not met</dt>
            <dd className="code">{clause}</dd>
          </>
        )}
        {confirming !== 'issue' && (
          <>
            <dt>Comment</dt>
            <dd>{comment.trim() || 'None'}</dd>
          </>
        )}
      </dl>
      <p className="muted small">
        {confirming === 'issue'
          ? 'The offer is final once issued.'
          : 'The decision is recorded with your name and cannot be changed.'}
      </p>
    </ConfirmDialog>
  );

  if (a.status === 'approved') {
    return (
      <div className="stack decide">
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          <button className="btn primary" disabled={busy} onClick={() => setConfirming('issue')}>
            <Icon name="send" size={18} />
            Issue offer
          </button>
        </div>
        {dialog}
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
  const canApprove = !ownWork && a.recommendedAmount !== null;
  const canReject = clause.trim() !== '' && comment.trim().length >= 3;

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
          Comment
          {a.recommendation === 'refer' ? ' (justification required to approve)' : ''}
          <textarea
            value={comment}
            placeholder="Reason for your decision"
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        <label>
          Clause not met (for rejection)
          <input
            type="text"
            className="code"
            list={`clauses-${a.id}`}
            placeholder={clauses[0] ?? 'CP-3.5'}
            value={clause}
            onChange={(e) => setClause(e.target.value)}
          />
          <datalist id={`clauses-${a.id}`}>
            {clauses.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          {clauses.length > 0 && (
            <small className="field-hint">Failed or referred rules: {clauses.join(', ')}</small>
          )}
        </label>
      </div>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <div className="decide-actions">
        <div className="row">
          <button
            className="btn primary"
            disabled={busy || !canApprove}
            onClick={() => setConfirming('approve')}
          >
            <Icon name="check" size={18} />
            Approve
          </button>
          <button
            className="btn danger"
            disabled={busy || !canReject}
            onClick={() => setConfirming('reject')}
          >
            <Icon name="close" size={18} />
            Reject
          </button>
        </div>
        <small className="muted">
          {a.recommendedAmount === null
            ? 'A decline has no amount to approve; it can only be rejected. '
            : ''}
          {!canReject && 'To reject, add a comment and the clause that was not met (PM-5).'}
        </small>
      </div>
      {dialog}
    </div>
  );
}
