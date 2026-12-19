import { useEffect, useState } from 'react';
import {
  api,
  type Application,
  type Assessment,
  type KnowledgeDocument,
  type Session,
} from './api';
import type { Page } from './App';
import {
  CardHeader,
  EmptyState,
  FilterTabs,
  NOT_ASSESSED,
  PageHeader,
  RecommendationMix,
  recommendationOf,
  STATUSES,
  StatCard,
  withLatest,
} from './Cards';
import {
  Badge,
  compactMoney,
  displayName,
  formatDate,
  greeting,
  initials,
  money,
  StatusDot,
  timeAgo,
} from './format';
import { Icon } from './Icon';
import { TableSkeleton } from './Skeleton';

type Queue = 'all' | 'pending' | 'new' | 'decided';

const today = new Date().toISOString().slice(0, 10);

export function Home({
  session,
  onOpen,
}: {
  session: Session;
  onOpen: (page: Page, id?: string) => void;
}) {
  const [applications, setApplications] = useState<Application[]>();
  const [assessments, setAssessments] = useState<Assessment[]>();
  const [documents, setDocuments] = useState<KnowledgeDocument[]>();
  const [queue, setQueue] = useState<Queue>('all');

  useEffect(() => {
    void api<Application[]>('applications', session).then(setApplications);
    void api<Assessment[]>('assessments', session).then(setAssessments);
    void api<KnowledgeDocument[]>('documents', session).then(setDocuments);
  }, [session]);

  const loaded = applications && assessments;
  const rows = loaded ? withLatest(applications, assessments) : [];
  const pending = (assessments ?? []).filter((a) => a.status === 'pending_approval');
  const senior = pending.filter((a) => a.approvalRequiredFrom === 'senior_credit_officer');
  const decided = (assessments ?? []).filter((a) =>
    ['approved', 'rejected', 'issued'].includes(a.status),
  );
  const approved = decided.filter((a) => a.status === 'approved' || a.status === 'issued');
  const latest = rows.flatMap((r) => (r.latest ? [r.latest] : []));
  const withDbr = latest.filter((a) => a.calculation);
  const averageDbr =
    withDbr.reduce((sum, a) => sum + a.calculation!.debtBurdenRatio, 0) / (withDbr.length || 1);
  const requested = (applications ?? []).reduce((sum, a) => sum + a.requestedAmount, 0);
  const canDecide = session.role !== 'loan_officer';

  const queues: Record<Queue, { label: string; test: (r: (typeof rows)[number]) => boolean }> = {
    all: { label: 'All', test: () => true },
    pending: { label: 'Awaiting decision', test: (r) => r.latest?.status === 'pending_approval' },
    new: { label: 'Not assessed', test: (r) => !r.latest },
    decided: {
      label: 'Decided',
      test: (r) => r.latest !== undefined && r.latest.status !== 'pending_approval',
    },
  };
  const shown = rows.filter(queues[queue].test);
  const inForce = (documents ?? []).filter((d) => !d.effectiveTo || d.effectiveTo >= today);

  return (
    <>
      <PageHeader
        eyebrow="Overview"
        title={`${greeting()}, ${displayName(session.username)}`}
        subtitle="Here is where personal lending stands today."
      >
        <button className="btn secondary" onClick={() => onOpen('Assistant')}>
          <Icon name="assistant" size={18} />
          Ask the policy
        </button>
        <button className="btn primary" onClick={() => onOpen('Applications')}>
          <Icon name="upload" size={18} />
          New application
        </button>
      </PageHeader>

      {pending.length > 0 && (
        <div className="alert-banner" role="status">
          <span className="alert-icon">
            <Icon name="bell" size={20} />
          </span>
          <div>
            <strong>
              {pending.length} {pending.length === 1 ? 'assessment is' : 'assessments are'} waiting
              for {canDecide ? 'your decision' : 'a credit officer'}
            </strong>
            <p>
              {senior.length > 0
                ? `${senior.length} ${senior.length === 1 ? 'needs' : 'need'} a Senior Credit Officer under PM-2.`
                : 'All of them are within a Credit Officer’s authority.'}
            </p>
          </div>
          <button className="btn primary push-end" onClick={() => onOpen('Decisions')}>
            {canDecide ? 'Review queue' : 'View queue'}
            <Icon name="arrow" size={18} />
          </button>
        </div>
      )}

      <div className="kpis">
        <StatCard
          icon="folder"
          label="Applications"
          value={applications?.length}
          note={applications && `EGP ${compactMoney(requested)} requested`}
          tone="info"
          onClick={() => onOpen('Applications')}
        />
        <StatCard
          icon="clock"
          label="Awaiting decision"
          value={assessments && pending.length}
          note={
            assessments &&
            (pending.length === 0
              ? 'Nothing is waiting'
              : senior.length > 0
                ? `${senior.length} need a senior officer`
                : 'Within credit officer authority')
          }
          tone="warn"
          onClick={() => onOpen('Decisions')}
        />
        <StatCard
          icon="checkCircle"
          label="Approved or issued"
          value={assessments && approved.length}
          note={
            assessments &&
            (decided.length === 0
              ? 'No decisions yet'
              : `${Math.round((approved.length / decided.length) * 100)}% of ${decided.length} decided`)
          }
          tone="ok"
          onClick={() => onOpen('Decisions')}
        />
        <StatCard
          icon="gauge"
          label="Average debt burden"
          value={loaded && (withDbr.length ? `${(averageDbr * 100).toFixed(1)}%` : '—')}
          note={loaded && `Across ${withDbr.length} latest assessments`}
          tone="neutral"
          onClick={() => onOpen('Decisions')}
        />
      </div>

      <div className="overview-grid">
        <section className="card queue-card">
          <CardHeader
            title="Work queue"
            subtitle="Every application with its latest assessment"
            action="All applications"
            onAction={() => onOpen('Applications')}
          />
          <div className="card-toolbar">
            <FilterTabs
              label="Queue"
              value={queue}
              onChange={setQueue}
              options={(Object.keys(queues) as Queue[]).map((key) => ({
                key,
                label: queues[key].label,
                count: loaded ? rows.filter(queues[key].test).length : undefined,
              }))}
            />
          </div>
          {!loaded ? (
            <TableSkeleton rows={5} columns={5} />
          ) : shown.length === 0 ? (
            <EmptyState icon="checkCircle" title="Nothing here">
              No application is in this queue.
            </EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="data-table interactive">
                <thead>
                  <tr>
                    <th>Application</th>
                    <th className="num">Requested</th>
                    <th>Recommendation</th>
                    <th>Status</th>
                    <th className="hide-md">Prepared by</th>
                    <th className="hide-md">Updated</th>
                    <th aria-label="Open" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map(({ application: a, latest: l }) => {
                    const status = l ? STATUSES[l.status] : NOT_ASSESSED;
                    const open = () =>
                      l ? onOpen('Decisions', l.id) : onOpen('Applications', a.id);
                    return (
                      <tr
                        key={a.id}
                        tabIndex={0}
                        onClick={open}
                        onKeyDown={(e) => e.key === 'Enter' && open()}
                      >
                        <td>
                          <span className="cell-main code">{a.id}</span>
                          <span className="cell-sub">Received {formatDate(a.applicationDate)}</span>
                        </td>
                        <td className="num">
                          <span className="cell-main">{money(a.requestedAmount)}</span>
                          <span className="cell-sub">EGP · {a.tenorMonths} mo</span>
                        </td>
                        <td>
                          {l ? (
                            <Badge tone={recommendationOf(l).tone}>
                              {recommendationOf(l).label}
                            </Badge>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td>
                          <StatusDot tone={status.tone}>{status.label}</StatusDot>
                        </td>
                        <td className="hide-md">
                          {l ? (
                            <span className="person">
                              <span className="avatar tiny" aria-hidden>
                                {initials(l.preparedBy)}
                              </span>
                              {l.preparedBy}
                            </span>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="hide-md muted nowrap">
                          {l ? timeAgo(l.decidedAt ?? l.createdAt) : '—'}
                        </td>
                        <td className="chevron-cell">
                          <Icon name="chevron" size={18} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="side-column">
          <section className="card">
            <CardHeader title="Recommendation mix" subtitle="All assessments to date" />
            <div className="card-body">
              {assessments ? (
                <RecommendationMix assessments={assessments} />
              ) : (
                <div className="bones">
                  <span className="bone" style={{ width: 60, height: 28 }} />
                  <span className="bone" style={{ height: 12 }} />
                  <span className="bone" style={{ height: 80 }} />
                </div>
              )}
            </div>
          </section>

          <section className="card">
            <CardHeader
              title="Policy in force"
              subtitle="Used for every new assessment"
              action="Library"
              onAction={() => onOpen('Assistant')}
            />
            <ul className="doc-mini">
              {!documents &&
                [0, 1, 2].map((i) => (
                  <li key={i}>
                    <span className="bone" style={{ width: 32, height: 32, borderRadius: 8 }} />
                    <span className="bone" style={{ flex: 1, height: 14 }} />
                  </li>
                ))}
              {inForce.map((d) => (
                <li key={d.code}>
                  <span className="doc-icon">
                    <Icon name="document" size={16} />
                  </span>
                  <span className="doc-mini-text">
                    <strong className="code">{d.code}</strong>
                    <small>Since {formatDate(d.effectiveFrom)}</small>
                  </span>
                  <Badge tone="ok">In force</Badge>
                </li>
              ))}
            </ul>
          </section>

          <section className="promo">
            <div>
              <h2>Have a policy question?</h2>
              <p>The assistant answers from the policy documents only, with the clause.</p>
              <button className="btn on-dark" onClick={() => onOpen('Assistant')}>
                <Icon name="assistant" size={18} />
                Ask the assistant
              </button>
            </div>
            <PromoArt />
          </section>
        </div>
      </div>
    </>
  );
}

/** A policy page and an answer bubble with a check: drawn here, so no image is needed. */
function PromoArt() {
  return (
    <svg className="promo-art" viewBox="0 0 120 120" aria-hidden>
      <rect x="18" y="14" width="62" height="80" rx="8" fill="currentColor" opacity="0.14" />
      <rect x="28" y="28" width="38" height="5" rx="2.5" fill="currentColor" opacity="0.5" />
      <rect x="28" y="40" width="30" height="4" rx="2" fill="currentColor" opacity="0.3" />
      <rect x="28" y="50" width="36" height="4" rx="2" fill="currentColor" opacity="0.3" />
      <rect x="28" y="60" width="24" height="4" rx="2" fill="currentColor" opacity="0.3" />
      <path
        d="M58 62h42a8 8 0 0 1 8 8v20a8 8 0 0 1-8 8H78l-10 9v-9h-10a8 8 0 0 1-8-8V70a8 8 0 0 1 8-8z"
        fill="var(--gold)"
      />
      <path
        d="m70 80 6 6 12-12"
        fill="none"
        stroke="#fff"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
