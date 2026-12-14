import type { ReactNode } from 'react';
import type { Assessment } from './api';

const money = (value: number) => value.toLocaleString('en-US');
const words = (value: string) => value.replaceAll('_', ' ');

/** React escapes all text, so model output is never treated as HTML. */
export function AssessmentCard({
  assessment: a,
  children,
}: {
  assessment: Assessment;
  children?: ReactNode;
}) {
  return (
    <article>
      <h3>
        {a.applicationId}: {words(a.recommendation)}
        {a.recommendedAmount !== null && ` EGP ${money(a.recommendedAmount)}`}
      </h3>
      <p>
        Status: <strong>{words(a.status)}</strong>
        {a.policyEdition && ` · Policy ${a.policyEdition}`}
        {a.approvalRequiredFrom && ` · Approver: ${words(a.approvalRequiredFrom)} or higher`}
      </p>
      {a.referralReason && <p className="error">Refer to human: {a.referralReason}</p>}
      <p>{a.memo}</p>
      {a.calculation && (
        <table>
          <tbody>
            <tr>
              <th>Annual rate</th>
              <td>{a.calculation.annualRatePercent}%</td>
              <th>Monthly installment (requested)</th>
              <td>{money(a.calculation.monthlyInstallment)}</td>
            </tr>
            <tr>
              <th>Debt burden ratio</th>
              <td>{(a.calculation.debtBurdenRatio * 100).toFixed(2)}%</td>
              <th>Maximum eligible amount</th>
              <td>{money(a.calculation.maximumEligibleAmount)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {a.rules.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Rule</th>
              <th>Result</th>
              <th>Actual</th>
              <th>Limit</th>
              <th>Source</th>
            </tr>
          </thead>
          <tbody>
            {a.rules.map((r) => (
              <tr key={r.rule} className={r.result === 'pass' ? '' : 'error'}>
                <td>{r.rule}</td>
                <td>{r.result}</td>
                <td>{r.actual}</td>
                <td>{r.limit}</td>
                <td>
                  {r.citation.documentCode} {r.citation.clause}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <small>Removed before assessment: {a.removedAttributes.map(words).join(', ')}</small>
      {a.decidedBy && (
        <p>
          Decided by {a.decidedBy}: {a.decisionComment}
        </p>
      )}
      {children}
    </article>
  );
}
