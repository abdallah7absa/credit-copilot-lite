import type { ReactNode } from 'react';
import type { Assessment } from './api';
import { Badge, money, percent, roleLabel, type Tone } from './format';

const RECOMMENDATIONS: Record<string, { label: string; tone: Tone }> = {
  approve: { label: 'Approve', tone: 'ok' },
  counter_offer: { label: 'Counter-offer', tone: 'info' },
  decline: { label: 'Decline', tone: 'bad' },
  refer: { label: 'Refer', tone: 'warn' },
};

const STATUSES: Record<Assessment['status'], { label: string; tone: Tone }> = {
  pending_approval: { label: 'Pending', tone: 'neutral' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  issued: { label: 'Issued', tone: 'ok' },
};

const RESULTS: Record<string, Tone> = { pass: 'ok', fail: 'bad', refer: 'warn' };

const dateTime = (iso: string) => iso.slice(0, 16).replace('T', ' ');

/** React escapes all text, so model output is never treated as HTML. */
export function AssessmentCard({
  assessment: a,
  children,
}: {
  assessment: Assessment;
  children?: ReactNode;
}) {
  const recommendation = RECOMMENDATIONS[a.recommendation] ?? {
    label: a.recommendation,
    tone: 'neutral',
  };
  const dbrRule = a.rules.find((r) => r.rule === 'Debt burden ratio');
  const c = a.calculation;

  return (
    <article className="panel">
      <div className="panel-head">
        <div className="row">
          <h3 className="code">{a.applicationId}</h3>
          <Badge tone={recommendation.tone}>{recommendation.label}</Badge>
          <Badge tone={STATUSES[a.status].tone}>{STATUSES[a.status].label}</Badge>
        </div>
        <span className="muted small">
          {a.policyEdition ?? 'No edition'} · prepared by {a.preparedBy} · {dateTime(a.createdAt)}
        </span>
      </div>
      <div className="panel-body">
        {a.referralReason && (
          <p className="notice warn">
            <strong>Referral reason:</strong> {a.referralReason}
          </p>
        )}

        {c && (
          <dl className="figures">
            <Figure
              label="Recommended"
              value={a.recommendedAmount === null ? '—' : money(a.recommendedAmount)}
              note={
                c.recommendedInstallment === null
                  ? undefined
                  : `${money(c.recommendedInstallment)} / month`
              }
            />
            <Figure label="Installment (requested)" value={money(c.monthlyInstallment)} />
            <Figure
              label="DBR"
              value={percent(c.debtBurdenRatio)}
              note={dbrRule ? dbrRule.limit : undefined}
            />
            <Figure label="Max. eligible" value={money(c.maximumEligibleAmount)} />
            <Figure label="Rate" value={`${c.annualRatePercent}%`} note="p.a., pricing table" />
          </dl>
        )}

        <div className="memo">
          <p className="muted small">Memo</p>
          <p>{a.memo}</p>
        </div>

        <Rules rules={a.rules} />

        <p className="muted small">
          Excluded attributes: {a.removedAttributes.join(', ').replaceAll('_', ' ') || 'none'}
          {a.approvalRequiredFrom && ` · Approver: ${roleLabel(a.approvalRequiredFrom)} or above`}
        </p>

        {a.decidedBy && (
          <p className={`notice ${a.status === 'rejected' ? 'error' : 'info'}`}>
            {a.status === 'rejected' ? 'Rejected' : 'Approved'} by {a.decidedBy}
            {a.decidedAt && ` on ${dateTime(a.decidedAt)}`}
            {a.decisionClause && `, clause ${a.decisionClause}`}
            {a.decisionComment && `: ${a.decisionComment}`}
          </p>
        )}
        {children}
      </div>
    </article>
  );
}

type Rule = Assessment['rules'][number];

/** Rules that did not pass come first; the passing ones are folded away. */
function Rules({ rules }: { rules: Rule[] }) {
  if (rules.length === 0) return null;
  const attention = rules.filter((r) => r.result !== 'pass');
  const passed = rules.filter((r) => r.result === 'pass');
  return (
    <div className="stack">
      {attention.length > 0 && <RuleTable rules={attention} />}
      {passed.length > 0 && (
        <details>
          <summary>
            {attention.length === 0
              ? `All ${passed.length} rules passed`
              : `${passed.length} rules passed`}
          </summary>
          <RuleTable rules={passed} />
        </details>
      )}
    </div>
  );
}

const readable = (text: string) =>
  text.replace(/\b\d{4,}\b/g, (n) => Number(n).toLocaleString('en-US'));

function RuleTable({ rules }: { rules: Rule[] }) {
  return (
    <div className="table-wrap">
      <table>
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
              <td>{r.rule}</td>
              <td>
                <Badge tone={RESULTS[r.result] ?? 'neutral'}>
                  {r.result.charAt(0).toUpperCase() + r.result.slice(1)}
                </Badge>
              </td>
              <td>{readable(r.actual)}</td>
              <td className="muted">{readable(r.limit)}</td>
              <td className="code nowrap">
                {r.citation.documentCode} {r.citation.clause}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="figure">
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <small>{note}</small>}
      </dd>
    </div>
  );
}
