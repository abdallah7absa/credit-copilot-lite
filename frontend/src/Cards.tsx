import type { ReactNode } from 'react';
import type { Application, Assessment } from './api';
import { formatDate, money, roleLabel, type Tone } from './format';
import { Icon, type IconName } from './Icon';

export const STATUSES: Record<Assessment['status'], { label: string; tone: Tone }> = {
  pending_approval: { label: 'Pending', tone: 'warn' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  issued: { label: 'Issued', tone: 'ok' },
};

export const RECOMMENDATIONS: Record<string, { label: string; tone: Tone }> = {
  approve: { label: 'Approve', tone: 'ok' },
  counter_offer: { label: 'Counter-offer', tone: 'info' },
  decline: { label: 'Decline', tone: 'bad' },
  refer: { label: 'Refer', tone: 'warn' },
};

/** The most recent assessment of each application. */
export function latestByApplication(assessments: Assessment[]) {
  const latest = new Map<string, Assessment>();
  for (const a of assessments) {
    const current = latest.get(a.applicationId);
    if (!current || a.createdAt > current.createdAt) latest.set(a.applicationId, a);
  }
  return latest;
}

/** The title of a page, a line about what it is for, and its main actions. */
export function PageHeader({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
      </div>
      {children && <div className="row">{children}</div>}
    </header>
  );
}

export function StatCard({
  icon,
  label,
  value,
  tone,
  onClick,
}: {
  icon: IconName;
  label: string;
  value?: number;
  tone: Tone;
  onClick: () => void;
}) {
  return (
    <button className="stat" onClick={onClick}>
      <span className={`stat-icon ${tone}`}>
        <Icon name={icon} size={22} />
      </span>
      <span className="stat-text">
        {value === undefined ? (
          <span className="bone" style={{ width: 40, height: 28 }} aria-hidden />
        ) : (
          <strong>{value}</strong>
        )}
        <small>{label}</small>
      </span>
    </button>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  children,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={28} />
      </span>
      <strong>{title}</strong>
      {children && <p className="muted">{children}</p>}
    </div>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
  children,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="section-head">
      <h2>{title}</h2>
      <div className="row">
        {children}
        {action && (
          <button className="link-action" onClick={onAction}>
            {action}
            <Icon name="chevron" size={18} />
          </button>
        )}
      </div>
    </div>
  );
}

export function ApplicationCard({
  application: a,
  latest,
  assessing,
  disabled,
  onAssess,
}: {
  application: Application;
  latest?: Assessment;
  assessing: boolean;
  disabled: boolean;
  onAssess: () => void;
}) {
  const status = latest ? STATUSES[latest.status] : { label: 'Not assessed', tone: 'neutral' };
  return (
    <article className="tile" data-app={a.id}>
      <div className="tile-top">
        <div>
          <h3>{a.id}</h3>
          <p className="muted">
            EGP {money(a.requestedAmount)} · {a.tenorMonths} months
          </p>
          <p className="muted small">Received {formatDate(a.applicationDate)}</p>
        </div>
        <span className="tile-art">
          <Icon name="folder" size={48} />
        </span>
      </div>
      <div className="row">
        <button className="btn primary" onClick={onAssess} disabled={disabled}>
          {assessing ? <span className="spinner" aria-hidden /> : <Icon name="play" size={18} />}
          {assessing ? 'Assessing' : 'Assess'}
        </button>
        <span className={`pill ${status.tone}`}>{status.label}</span>
      </div>
    </article>
  );
}

export function PendingCard({
  assessment: a,
  onReview,
}: {
  assessment: Assessment;
  onReview: () => void;
}) {
  const recommendation = RECOMMENDATIONS[a.recommendation] ?? {
    label: a.recommendation,
    tone: 'neutral',
  };
  const needs =
    a.approvalRequiredFrom === null
      ? { label: 'Can only be rejected', tone: 'neutral' }
      : a.approvalRequiredFrom === 'senior_credit_officer'
        ? { label: `Needs ${roleLabel(a.approvalRequiredFrom)}`, tone: 'bad' }
        : { label: `${roleLabel(a.approvalRequiredFrom)} or above`, tone: 'warn' };
  return (
    <article className="tile">
      <h3>
        {a.applicationId} · {recommendation.label}
      </h3>
      <div className="tile-row">
        <p className="muted small">
          {a.recommendedAmount === null ? 'No amount' : `EGP ${money(a.recommendedAmount)}`} ·
          prepared by {a.preparedBy} · {a.policyEdition}
        </p>
        <div className="row">
          <span className={`pill ${needs.tone}`}>{needs.label}</span>
          <button className="btn primary" onClick={onReview}>
            <Icon name="decisions" size={18} />
            Review
          </button>
        </div>
      </div>
    </article>
  );
}
