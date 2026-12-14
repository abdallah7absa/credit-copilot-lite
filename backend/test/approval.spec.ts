import { checkApproval, requiredApprover, type ApprovalRequest } from '../src/domain/approval.js';
import {
  AuthorityLimitExceeded,
  FourEyesViolation,
  InvalidStatusChange,
} from '../src/domain/errors.js';

const limits = { loan_officer: 0, credit_officer: 250_000, senior_credit_officer: 500_000 };

const request = (changes: Partial<ApprovalRequest> = {}): ApprovalRequest => ({
  status: 'pending_approval',
  recommendation: 'approve',
  amount: 300_000,
  preparedBy: 'loan1',
  approver: { username: 'credit1', role: 'credit_officer' },
  comment: '',
  ...changes,
});

const senior = { username: 'senior1', role: 'senior_credit_officer' } as const;

describe('checkApproval', () => {
  it('rejects a Credit Officer above the authority limit', () => {
    expect(() => checkApproval(request(), limits)).toThrow(AuthorityLimitExceeded);
  });

  it('allows an amount exactly at the limit', () => {
    expect(() => checkApproval(request({ amount: 250_000 }), limits)).not.toThrow();
  });

  it('never lets a Loan Officer approve', () => {
    const approver = { username: 'loan2', role: 'loan_officer' } as const;
    expect(() => checkApproval(request({ amount: 1, approver }), limits)).toThrow(
      AuthorityLimitExceeded,
    );
  });

  it('stops the preparer approving their own memo', () => {
    const own = request({ approver: senior, preparedBy: 'senior1' });
    expect(() => checkApproval(own, limits)).toThrow(FourEyesViolation);
  });

  it('needs a senior officer and a justification for a referral', () => {
    const referred = request({ recommendation: 'refer', amount: 100_000 });
    expect(() => checkApproval(referred, limits)).toThrow(AuthorityLimitExceeded);
    expect(() => checkApproval({ ...referred, approver: senior }, limits)).toThrow(
      InvalidStatusChange,
    );
    expect(() =>
      checkApproval({ ...referred, approver: senior, comment: 'Checked by phone' }, limits),
    ).not.toThrow();
  });

  it('cannot approve a decline or an already decided assessment', () => {
    expect(() =>
      checkApproval(request({ recommendation: 'decline', amount: null }), limits),
    ).toThrow(InvalidStatusChange);
    expect(() => checkApproval(request({ status: 'rejected' }), limits)).toThrow(
      InvalidStatusChange,
    );
  });
});

describe('requiredApprover', () => {
  it('is the lowest role with enough authority', () => {
    expect(requiredApprover('approve', 200_000, limits)).toBe('credit_officer');
    expect(requiredApprover('approve', 300_000, limits)).toBe('senior_credit_officer');
    expect(requiredApprover('approve', 900_000, limits)).toBeNull();
    expect(requiredApprover('decline', null, limits)).toBeNull();
  });
});
