import type { ReactNode } from 'react';
import type { Assessment } from './api';
import { recommendationOf, STATUSES } from './Cards';
import { Badge, formatDateTime, money, percent, roleLabel, type Tone } from './format';
import { Icon, type IconName } from './Icon';

const RESULTS: Record<string, Tone> = { pass: 'ok', fail: 'bad', refer: 'warn' };

/** React escapes all text, so model output is never treated as HTML. */
export function AssessmentCard({
  assessment: a,
  children,
}: {
  assessment: Assessment;
  children?: ReactNode;
}) {
  const recommendation = recommendationOf(a);
  const status = STATUSES[a.status];
  const dbrRule = a.rules.find((r) => r.rule === 'Debt burden ratio');
  const c = a.calculation;

  return (
    <article className="card assessment">
      <header className="assessment-head">
        <div className="assessment-title">
          <span className="eyebrow">Credit assessment</span>
          <div className="row">
            <h2 className="code">{a.applicationId}</h2>
            <Badge tone={recommendation.tone}>{recommendation.label}</Badge>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="muted small">
            {a.policyEdition ?? 'No policy edition'} · prepared by {a.preparedBy} ·{' '}
            {formatDateTime(a.createdAt)}
          </p>
        </div>
        <div className="headline-amount">
          <span>Recommended amount</span>
          <strong>
            {a.recommendedAmount === null ? (
              '—'
            ) : (
              <>
                <small>EGP</small> {money(a.recommendedAmount)}
              </>
            )}
          </strong>
          {c?.recommendedInstallment != null && (
            <span className="muted small">{money(c.recommendedInstallment)} per month</span>
          )}
        </div>
      </header>

      <div className="assessment-body">
        {a.status === 'superseded' && (
          <p className="notice info">
            <Icon name="history" size={18} />
            <span>
              A newer assessment of {a.applicationId} replaced this one. It is kept for the audit
              trail and can no longer be decided.
            </span>
          </p>
        )}
        {!c && (
          <p className="notice error">
            <Icon name="error" size={18} />
            <span>
              <strong>The automatic assessment could not finish</strong>, so no figures were
              calculated and nothing can be approved. Re-assess the application, or reject it with a
              clause after reviewing the documents yourself.
            </span>
          </p>
        )}
        {a.referralReason && (
          <p className="notice warn">
            <Icon name="warning" size={18} />
            <span>
              <strong>Referral reason:</strong> {a.referralReason}
            </span>
          </p>
        )}

        {c && (
          <dl className="figures">
            <Figure
              icon="money"
              label="Requested installment"
              value={`EGP ${money(c.monthlyInstallment)}`}
              note="per month"
            />
            <Figure
              icon="gauge"
              label="Debt burden ratio"
              value={percent(c.debtBurdenRatio)}
              note={dbrRule?.limit}
              tone={dbrRule ? RESULTS[dbrRule.result] : undefined}
            />
            <Figure
              icon="trend"
              label="Maximum eligible"
              value={`EGP ${money(c.maximumEligibleAmount)}`}
              note="under the policy limits"
            />
            <Figure
              icon="chart"
              label="Interest rate"
              value={`${c.annualRatePercent}%`}
              note="per year, pricing table"
            />
          </dl>
        )}

        <div className="assessment-columns">
          <section className="memo">
            <h3>
              <Icon name="document" size={18} />
              Credit memo
              <span className="ai-tag" title="Worded by the AI; every figure is filled in by code">
                AI-drafted
              </span>
            </h3>
            <p>{a.memo}</p>
          </section>
          <AuditTrail assessment={a} />
        </div>

        <Rules rules={a.rules} />

        <p className="privacy-note">
          <Icon name="shield" size={16} />
          <span>
            Not used in this assessment:{' '}
            {a.removedAttributes.join(', ').replaceAll('_', ' ') || 'nothing was removed'}.
          </span>
        </p>

        {children}
      </div>
    </article>
  );
}

/** Who prepared it and who decided it, in order, as the audit log records them. */
function AuditTrail({ assessment: a }: { assessment: Assessment }) {
  const steps: { tone: Tone; icon: IconName; title: string; detail: ReactNode }[] = [
    {
      tone: 'info',
      icon: 'play',
      title: `Assessed by ${a.preparedBy}`,
      detail: formatDateTime(a.createdAt),
    },
  ];
  if (a.decidedBy) {
    const rejected = a.status === 'rejected';
    steps.push({
      tone: rejected ? 'bad' : 'ok',
      icon: rejected ? 'close' : 'check',
      title: `${rejected ? 'Rejected' : 'Approved'} by ${a.decidedBy}`,
      detail: (
        <>
          {a.decidedAt && formatDateTime(a.decidedAt)}
          {a.decisionClause && ` · clause ${a.decisionClause}`}
          {a.decisionComment && <q>{a.decisionComment}</q>}
        </>
      ),
    });
  }
  if (a.status === 'superseded') {
    steps.push({
      tone: 'neutral',
      icon: 'refresh',
      title: 'Superseded',
      detail: 'Replaced by a newer assessment before anyone decided',
    });
  }
  if (a.status === 'issued') {
    steps.push({ tone: 'info', icon: 'send', title: 'Offer issued', detail: 'Final' });
  }
  if (a.status === 'pending_approval') {
    steps.push({
      tone: 'warn',
      icon: 'clock',
      title: 'Awaiting decision',
      detail: a.approvalRequiredFrom
        ? `${roleLabel(a.approvalRequiredFrom)} or above may approve`
        : 'Can only be rejected',
    });
  }
  return (
    <section className="audit">
      <h3>
        <Icon name="history" size={18} />
        Audit trail
      </h3>
      <ol className="timeline">
        {steps.map((s) => (
          <li key={s.title} className={s.tone}>
            <span className="timeline-dot">
              <Icon name={s.icon} size={12} />
            </span>
            <strong>{s.title}</strong>
            <span className="muted small">{s.detail}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

type Rule = Assessment['rules'][number];

/** Rules that did not pass come first; the passing ones are folded away. */
function Rules({ rules }: { rules: Rule[] }) {
  if (rules.length === 0) return null;
  const attention = rules.filter((r) => r.result !== 'pass');
  const passed = rules.filter((r) => r.result === 'pass');
  const count = (result: string) => rules.filter((r) => r.result === result).length;
  return (
    <section className="rules">
      <div className="rules-head">
        <h3>
          <Icon name="rules" size={18} />
          Policy checks
        </h3>
        <div className="row">
          <Badge tone="ok">{count('pass')} passed</Badge>
          {count('refer') > 0 && <Badge tone="warn">{count('refer')} referred</Badge>}
          {count('fail') > 0 && <Badge tone="bad">{count('fail')} failed</Badge>}
        </div>
      </div>
      {attention.length > 0 && <RuleTable rules={attention} />}
      {passed.length > 0 && (
        <details>
          <summary>
            <Icon name="expand" size={18} />
            {attention.length === 0
              ? `All ${passed.length} rules passed`
              : `Show ${passed.length} passed rules`}
          </summary>
          <RuleTable rules={passed} />
        </details>
      )}
    </section>
  );
}

const readable = (text: string) =>
  text.replace(/\b\d{4,}\b/g, (n) => Number(n).toLocaleString('en-US'));

function RuleTable({ rules }: { rules: Rule[] }) {
  return (
    <div className="table-wrap bordered">
      <table className="data-table">
        <thead>
          <tr>
            <th>Rule</th>
            <th>Result</th>
            <th>Applicant</th>
            <th>Requirement</th>
            <th>Clause</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.rule}>
              <td>
                <span className="cell-main">{r.rule}</span>
              </td>
              <td>
                <Badge tone={RESULTS[r.result] ?? 'neutral'}>
                  {r.result.charAt(0).toUpperCase() + r.result.slice(1)}
                </Badge>
              </td>
              <td>{readable(r.actual)}</td>
              <td className="muted">{readable(r.limit)}</td>
              <td className="nowrap">
                <span className="clause">
                  {r.citation.documentCode} {r.citation.clause}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figure({
  icon,
  label,
  value,
  note,
  tone,
}: {
  icon: IconName;
  label: string;
  value: string;
  note?: string;
  tone?: Tone;
}) {
  return (
    <div className={`figure${tone ? ` ${tone}` : ''}`}>
      <dt>
        <Icon name={icon} size={16} />
        {label}
      </dt>
      <dd>
        {value}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}
