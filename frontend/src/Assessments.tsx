import { useEffect, useState } from 'react';
import { api, ApiError, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import {
  approverOf,
  EmptyState,
  FilterTabs,
  PageHeader,
  RECOMMENDATIONS,
  recommendationOf,
  STATUSES,
} from './Cards';
import { ConfirmDialog } from './ConfirmDialog';
import { Badge, money, roleLabel, StatusDot, timeAgo } from './format';
import { Icon } from './Icon';
import { AssessmentCardSkeleton, ListSkeleton, Loading } from './Skeleton';
import { useToast } from './Toast';
import { useAction } from './useAction';

const FILTERS = {
  pending: { label: 'Pending', test: (a: Assessment) => a.status === 'pending_approval' },
  decided: {
    label: 'Decided',
    // Superseded ones were never decided; they stay under All for the audit trail.
    test: (a: Assessment) => !['pending_approval', 'superseded'].includes(a.status),
  },
  all: { label: 'All', test: () => true },
};

type Filter = keyof typeof FILTERS;

/** The queue on the left; the assessment it opens, with the decision form, on the right. */
export function Assessments({
  session,
  selectedId,
  onSelect,
}: {
  session: Session;
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [filter, setFilter] = useState<Filter>('pending');
  const [search, setSearch] = useState('');

  const load = async () => setAssessments(await api('assessments', session));

  // Other officers decide too: refresh while the page is open, so nobody acts on stale data.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load().catch(() => {});
    }, 20_000);
    return () => clearInterval(timer);
    // The session does not change while the page is open.
  }, [session]);

  useEffect(() => {
    void api<Assessment[]>('assessments', session).then((list) => {
      setAssessments(list);
      // An assessment opened by link may not be pending: show it anyway.
      const opened = list.find((a) => a.id === selectedId);
      if (opened && !FILTERS.pending.test(opened)) setFilter('all');
      else if (!list.some(FILTERS.pending.test)) setFilter('all');
    });
    // Only on arrival: later selections come from this list.
  }, [session]);

  const term = search.trim().toLowerCase();
  const shown = (assessments ?? [])
    .filter(FILTERS[filter].test)
    .filter((a) => !term || `${a.applicationId} ${a.preparedBy}`.toLowerCase().includes(term))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const selected =
    (assessments ?? []).find((a) => a.id === selectedId) ?? (selectedId ? undefined : shown[0]);

  return (
    <>
      <PageHeader
        eyebrow="Approvals"
        title="Decisions"
        subtitle={
          session.role === 'loan_officer'
            ? 'Assessments and their outcome. Approving needs a credit officer.'
            : 'Review each assessment, then approve or reject it within your authority.'
        }
      />
      <div className="master-detail">
        <aside className="card queue-list" aria-label="Assessments">
          <div className="queue-list-head">
            <FilterTabs
              label="Filter"
              value={filter}
              onChange={setFilter}
              options={(Object.keys(FILTERS) as Filter[]).map((key) => ({
                key,
                label: FILTERS[key].label,
                count: assessments?.filter(FILTERS[key].test).length,
              }))}
            />
            <label className="search-field compact">
              <Icon name="search" size={18} />
              <input
                type="search"
                placeholder="Application or officer"
                aria-label="Search assessments"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
          </div>
          {!assessments && <ListSkeleton rows={4} />}
          {assessments && shown.length === 0 && (
            <EmptyState
              icon={term ? 'search' : 'checkCircle'}
              title={term ? 'No matching assessments' : 'All caught up'}
            >
              {term
                ? `No assessment matches “${search.trim()}”.`
                : filter === 'pending'
                  ? 'Nothing is waiting for a decision.'
                  : 'Assessments appear here after an application is assessed.'}
            </EmptyState>
          )}
          <ul className="queue-items">
            {shown.map((a) => {
              const recommendation = recommendationOf(a);
              const status = STATUSES[a.status];
              return (
                <li key={a.id}>
                  <button
                    className="queue-item"
                    aria-current={selected?.id === a.id ? 'true' : undefined}
                    onClick={() => onSelect(a.id)}
                  >
                    <span className="queue-item-top">
                      <strong className="code">{a.applicationId}</strong>
                      <Badge tone={recommendation.tone}>{recommendation.label}</Badge>
                    </span>
                    <span className="queue-item-amount">
                      {a.recommendedAmount === null
                        ? 'No amount'
                        : `EGP ${money(a.recommendedAmount)}`}
                    </span>
                    <span className="queue-item-meta">
                      <StatusDot tone={status.tone}>{status.label}</StatusDot>
                      <span className="muted">
                        {a.preparedBy} · {timeAgo(a.createdAt)}
                      </span>
                    </span>
                    {a.status === 'pending_approval' && (
                      <span className={`approver ${approverOf(a).tone}`}>
                        <Icon name="shield" size={14} />
                        {approverOf(a).label}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </aside>

        <div className="detail">
          {!assessments ? (
            <Loading count={1}>
              <AssessmentCardSkeleton />
            </Loading>
          ) : selected ? (
            <AssessmentCard key={selected.id} assessment={selected}>
              {session.role !== 'loan_officer' && (
                <Decide session={session} assessment={selected} onDone={load} />
              )}
            </AssessmentCard>
          ) : (
            <div className="card">
              <EmptyState icon="decisions" title="Select an assessment">
                {selectedId
                  ? 'That assessment was not found. Choose one from the list.'
                  : 'Choose an assessment from the list to review it.'}
              </EmptyState>
            </div>
          )}
        </div>
      </div>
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
      } catch (error) {
        // Someone else decided first, or a newer assessment replaced this one: show the truth.
        if (error instanceof ApiError && error.status === 409) {
          await onDone();
          toast(error.message, 'error');
          return;
        }
        throw error;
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
      <section className="decision-panel">
        <div className="decision-head">
          <h3>Issue the offer</h3>
          <p className="muted small">Approved. Issuing sends the final offer to the customer.</p>
        </div>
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
      </section>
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
    <section className="decision-panel">
      <div className="decision-head">
        <h3>Your decision</h3>
        <p className="muted small">
          Recorded with your name and time. It cannot be changed afterwards.
        </p>
      </div>
      {ownWork && (
        <p className="notice info">
          <Icon name="info" size={18} />
          Prepared by you. Another officer must approve (PM-3).
        </p>
      )}
      {needsHigher && !ownWork && (
        <p className="notice warn">
          <Icon name="warning" size={18} />
          Above your authority. Requires a {roleLabel(a.approvalRequiredFrom!)} (PM-2).
        </p>
      )}
      <div className="form-grid">
        <label className="field">
          <span>
            Comment
            {a.recommendation === 'refer' ? ' (justification required to approve)' : ''}
          </span>
          <textarea
            value={comment}
            placeholder="Reason for your decision"
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Clause not met (for rejection)</span>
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
    </section>
  );
}
