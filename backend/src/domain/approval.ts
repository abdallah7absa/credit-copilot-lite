import { AuthorityLimitExceeded, FourEyesViolation, InvalidStatusChange } from './errors.js';
import type { AssessmentStatus, Recommendation, Role } from './types.js';

export type AuthorityLimits = Record<Role, number>;

export interface ApprovalRequest {
  status: AssessmentStatus;
  recommendation: Recommendation;
  amount: number | null;
  preparedBy: string;
  approver: { username: string; role: Role };
  comment: string;
}

/** PM-2 (limits), PM-3 (four eyes) and PM-4 (referrals need a senior and a justification). */
export function checkApproval(request: ApprovalRequest, limits: AuthorityLimits): void {
  const { status, recommendation, amount, preparedBy, approver, comment } = request;

  if (status !== 'pending_approval') {
    throw new InvalidStatusChange(`Only a pending assessment can be approved, not ${status}`);
  }
  if (amount === null || recommendation === 'decline') {
    throw new InvalidStatusChange('There is no amount to approve; this can only be rejected');
  }
  if (preparedBy === approver.username) {
    throw new FourEyesViolation('The person who prepared the memo may not approve it (PM-3)');
  }
  if (recommendation === 'refer') {
    if (approver.role !== 'senior_credit_officer') {
      throw new AuthorityLimitExceeded('Referred applications need a Senior Credit Officer (PM-4)');
    }
    if (!comment.trim()) {
      throw new InvalidStatusChange('Approving a referral needs a written justification (PM-4)');
    }
  }
  if (amount > limits[approver.role]) {
    throw new AuthorityLimitExceeded(
      `EGP ${amount} is above the ${approver.role} limit of EGP ${limits[approver.role]} (PM-2)`,
    );
  }
}

/** The lowest role that may approve this recommendation, or null if nobody in the app may. */
export function requiredApprover(
  recommendation: Recommendation,
  amount: number | null,
  limits: AuthorityLimits,
): Role | null {
  if (amount === null || recommendation === 'decline') return null;
  const roles: Role[] =
    recommendation === 'refer'
      ? ['senior_credit_officer']
      : ['credit_officer', 'senior_credit_officer'];
  return roles.find((role) => amount <= limits[role]) ?? null;
}
