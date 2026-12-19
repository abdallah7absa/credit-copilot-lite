/** A pointer to the exact chunk a value or statement came from. */
export interface Citation {
  chunkId: string;
  documentCode: string;
  clause: string;
}

export interface PolicyChunk {
  id: string;
  documentCode: string;
  clauseId: string;
  text: string;
}

export type Role = 'loan_officer' | 'credit_officer' | 'senior_credit_officer';

export type Recommendation = 'approve' | 'counter_offer' | 'decline' | 'refer';

/** Superseded: replaced by a newer assessment of the same application before anyone decided. */
export type AssessmentStatus =
  'pending_approval' | 'approved' | 'rejected' | 'issued' | 'superseded';
