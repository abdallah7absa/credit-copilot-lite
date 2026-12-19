import type { ReactNode } from 'react';
import type { Application, Assessment } from './api';
import { roleLabel, type Tone } from './format';
import { Icon, type IconName } from './Icon';

export const STATUSES: Record<Assessment['status'], { label: string; tone: Tone }> = {
  pending_approval: { label: 'Pending', tone: 'warn' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  issued: { label: 'Offer issued', tone: 'info' },
  superseded: { label: 'Superseded', tone: 'neutral' },
};

export const NOT_ASSESSED = { label: 'Not assessed', tone: 'neutral' as Tone };

export const RECOMMENDATIONS: Record<string, { label: string; tone: Tone }> = {
  approve: { label: 'Approve', tone: 'ok' },
  counter_offer: { label: 'Counter-offer', tone: 'info' },
  refer: { label: 'Refer', tone: 'warn' },
  decline: { label: 'Decline', tone: 'bad' },
};

export const recommendationOf = (a: Assessment) =>
  RECOMMENDATIONS[a.recommendation] ?? { label: a.recommendation, tone: 'neutral' as Tone };

/** Who may approve it, as a short label with a tone for how senior they must be. */
export function approverOf(a: Assessment): { label: string; tone: Tone } {
  if (a.approvalRequiredFrom === null) return { label: 'Can only be rejected', tone: 'neutral' };
  if (a.approvalRequiredFrom === 'senior_credit_officer')
    return { label: `Needs ${roleLabel(a.approvalRequiredFrom)}`, tone: 'bad' };
  return { label: `${roleLabel(a.approvalRequiredFrom)} or above`, tone: 'warn' };
}

/** The most recent assessment of each application. */
export function latestByApplication(assessments: Assessment[]) {
  const latest = new Map<string, Assessment>();
  for (const a of assessments) {
    const current = latest.get(a.applicationId);
    if (!current || a.createdAt > current.createdAt) latest.set(a.applicationId, a);
  }
  return latest;
}

/** Each application with its latest assessment, newest application first. */
export function withLatest(applications: Application[], assessments: Assessment[]) {
  const latest = latestByApplication(assessments);
  return [...applications]
    .sort((a, b) => b.applicationDate.localeCompare(a.applicationDate))
    .map((application) => ({ application, latest: latest.get(application.id) }));
}

/** The title of a page, a line about what it is for, and its main actions. */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow?: string;
  title: string;
  subtitle: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h1>{title}</h1>
        <p className="muted">{subtitle}</p>
      </div>
      {children && <div className="row">{children}</div>}
    </header>
  );
}

/** A headline figure: what it counts, the number, and one line of context. */
export function StatCard({
  icon,
  label,
  value,
  note,
  tone,
  onClick,
}: {
  icon: IconName;
  label: string;
  value?: ReactNode;
  note?: ReactNode;
  tone: Tone;
  onClick: () => void;
}) {
  return (
    <button className="kpi" onClick={onClick}>
      <span className="kpi-head">
        <span className="kpi-label">{label}</span>
        <span className={`kpi-icon ${tone}`}>
          <Icon name={icon} size={18} />
        </span>
      </span>
      {value === undefined ? (
        <span className="bone" style={{ width: 72, height: 32 }} aria-hidden />
      ) : (
        <strong className="kpi-value">{value}</strong>
      )}
      <span className="kpi-note">{note ?? ' '}</span>
    </button>
  );
}

export function EmptyState({
  icon = 'inbox',
  title,
  children,
  action,
}: {
  icon?: IconName;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon name={icon} size={24} />
      </span>
      <strong>{title}</strong>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  );
}

/** The title row of a card, with an optional link to see more. */
export function CardHeader({
  title,
  subtitle,
  action,
  onAction,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: string;
  onAction?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="card-head">
      <div>
        <h2>{title}</h2>
        {subtitle && <p className="muted small">{subtitle}</p>}
      </div>
      <div className="row">
        {children}
        {action && (
          <button className="link-action" onClick={onAction}>
            {action}
            <Icon name="arrow" size={16} />
          </button>
        )}
      </div>
    </div>
  );
}

/** Tabs that filter a list, each with how many items it shows. */
export function FilterTabs<K extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: K;
  options: { key: K; label: string; count?: number }[];
  onChange: (key: K) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.key} aria-pressed={value === o.key} onClick={() => onChange(o.key)}>
          {o.label}
          {o.count !== undefined && <span className="tab-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * How the assessments split by recommendation: one segmented bar, with a legend that
 * names every part and gives its count, so nothing depends on colour alone.
 */
export function RecommendationMix({ assessments }: { assessments: Assessment[] }) {
  const total = assessments.length;
  const parts = Object.entries(RECOMMENDATIONS).map(([key, r]) => ({
    key,
    ...r,
    count: assessments.filter((a) => a.recommendation === key).length,
  }));
  const share = (count: number) => (total ? Math.round((count / total) * 100) : 0);
  return (
    <div className="mix">
      <div className="mix-total">
        <strong>{total}</strong>
        <span className="muted small">assessments</span>
      </div>
      <div className="mix-bar" role="img" aria-label="Assessments by recommendation">
        {total === 0 && <span className="mix-empty" />}
        {parts
          .filter((p) => p.count > 0)
          .map((p) => (
            <span
              key={p.key}
              className={`mix-seg ${p.tone}`}
              style={{ flexGrow: p.count }}
              title={`${p.label}: ${p.count} of ${total} (${share(p.count)}%)`}
            />
          ))}
      </div>
      <ul className="mix-legend">
        {parts.map((p) => (
          <li key={p.key}>
            <span className={`legend-dot ${p.tone}`} aria-hidden />
            <span>{p.label}</span>
            <span className="legend-value">
              {p.count}
              <small>{share(p.count)}%</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
