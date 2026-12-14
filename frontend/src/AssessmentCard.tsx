import type { ReactNode } from 'react';
import type { Assessment } from './api';
import { Badge, money, percent, roleLabel, type Tone } from './format';

const RECOMMENDATIONS: Record<string, { label: string; tone: Tone }> = {
  approve: { label: 'Recommend approval', tone: 'ok' },
  counter_offer: { label: 'Counter-offer', tone: 'info' },
  decline: { label: 'Recommend decline', tone: 'bad' },
  refer: { label: 'Refer to a person', tone: 'warn' },
};

const STATUSES: Record<Assessment['status'], { label: string; tone: Tone }> = {
  pending_approval: { label: 'Pending approval', tone: 'warn' },
  approved: { label: 'Approved', tone: 'ok' },
  rejected: { label: 'Rejected', tone: 'bad' },
  issued: { label: 'Offer issued', tone: 'ok' },
};

const RESULTS: Record<string, { label: string; tone: Tone }> = {
  pass: { label: '✓ Pass', tone: 'ok' },
  fail: { label: '✗ Fail', tone: 'bad' },
  refer: { label: '! Refer', tone: 'warn' },
};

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
  const status = STATUSES[a.status];
  const dbrRule = a.rules.find((r) => r.rule === 'Debt burden ratio');
  const c = a.calculation;

  return (
    <article className="card">
      <div className="card-header">
        <div className="row">
          <h3>{a.applicationId}</h3>
          <Badge tone={recommendation.tone}>{recommendation.label}</Badge>
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
        <span className="muted small">
          {a.policyEdition ? `Policy ${a.policyEdition}` : 'No policy edition'} · prepared by{' '}
          {a.preparedBy}
        </span>
      </div>

      {a.referralReason && (
        <p className="banner warn">
          <strong>Why it needs a person:</strong> {a.referralReason}
        </p>
      )}

      {c && (
        <div className="stats">
          <Stat
            label="Recommended amount"
            value={a.recommendedAmount === null ? '—' : `EGP ${money(a.recommendedAmount)}`}
            note={
              c.recommendedInstallment === null
                ? undefined
                : `${money(c.recommendedInstallment)} a month`
            }
          />
          <Stat label="Installment (requested)" value={money(c.monthlyInstallment)} />
          <Stat
            label="Debt burden ratio"
            value={percent(c.debtBurdenRatio)}
            note={dbrRule ? `limit: ${dbrRule.limit}` : undefined}
          />
          <Stat label="Maximum eligible" value={`EGP ${money(c.maximumEligibleAmount)}`} />
          <Stat
            label="Annual rate"
            value={`${c.annualRatePercent}%`}
            note="from the pricing table"
          />
        </div>
      )}

      <div className="memo">
        <p className="muted small">Credit memo</p>
        <p>{a.memo}</p>
      </div>

      <Rules rules={a.rules} />

      <p className="muted small">
        Removed before assessment: {a.removedAttributes.join(', ').replaceAll('_', ' ') || 'none'}
        {a.approvalRequiredFrom &&
          ` · Approval needs: ${roleLabel(a.approvalRequiredFrom)} or higher`}
      </p>

      {a.decidedBy && (
        <p className={`banner ${a.status === 'rejected' ? 'error' : 'info'}`}>
          {a.status === 'rejected' ? 'Rejected' : 'Approved'} by <strong>{a.decidedBy}</strong>
          {a.decisionClause && ` under ${a.decisionClause}`}
          {a.decisionComment && `: “${a.decisionComment}”`}
        </p>
      )}
      {children}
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
              : `${passed.length} other rules passed`}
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
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => {
            const result = RESULTS[r.result] ?? { label: r.result, tone: 'neutral' as Tone };
            return (
              <tr key={r.rule}>
                <td>{r.rule}</td>
                <td>
                  <Badge tone={result.tone}>{result.label}</Badge>
                </td>
                <td className="num">{readable(r.actual)}</td>
                <td className="muted">{readable(r.limit)}</td>
                <td className="muted nowrap">
                  {r.citation.documentCode} {r.citation.clause}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {note && <div className="muted small">{note}</div>}
    </div>
  );
}
