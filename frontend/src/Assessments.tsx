import { useEffect, useState } from 'react';
import { api, type Assessment, type Session } from './api';
import { AssessmentCard } from './AssessmentCard';
import { useAction } from './useAction';

export function Assessments({ session }: { session: Session }) {
  const [assessments, setAssessments] = useState<Assessment[]>([]);

  const load = async () => setAssessments(await api('assessments', session));

  useEffect(() => {
    void api<Assessment[]>('assessments', session).then(setAssessments);
  }, [session]);

  return (
    <>
      <h2>Decisions</h2>
      {assessments.length === 0 && <p>No assessments yet.</p>}
      {assessments.map((a) => (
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
  assessment,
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
      await api(`assessments/${assessment.id}/${action}`, session, body, 'POST');
      await onDone();
    });

  if (assessment.status === 'approved') {
    return (
      <p>
        <button disabled={busy} onClick={() => void send('issue')}>
          Issue offer
        </button>
      </p>
    );
  }
  if (assessment.status !== 'pending_approval') return null;

  return (
    <>
      <div className="row">
        <input
          type="text"
          placeholder="Comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <input
          type="text"
          placeholder="Clause (to reject), e.g. CP-3.5"
          value={clause}
          onChange={(e) => setClause(e.target.value)}
        />
        <button disabled={busy} onClick={() => void send('approve', { comment })}>
          Approve
        </button>
        <button disabled={busy} onClick={() => void send('reject', { comment, clause })}>
          Reject
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </>
  );
}
