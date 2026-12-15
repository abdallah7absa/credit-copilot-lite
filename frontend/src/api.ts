export interface Session {
  token: string;
  username: string;
  role: 'loan_officer' | 'credit_officer' | 'senior_credit_officer';
}

export interface Answer {
  answer: string;
  citations: { chunkId: string; documentCode: string; clause: string; page: number }[];
  reason?: string;
}

export interface KnowledgeDocument {
  code: string;
  fileName: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  chunkCount: number;
}

export interface IngestionReport {
  fileName: string;
  status: string;
  chunks: number;
  error?: string;
}

export interface Application {
  id: string;
  applicationDate: string;
  requestedAmount: number;
  tenorMonths: number;
}

export interface Assessment {
  id: string;
  applicationId: string;
  status: 'pending_approval' | 'approved' | 'rejected' | 'issued';
  recommendation: string;
  recommendedAmount: number | null;
  approvalRequiredFrom: string | null;
  policyEdition: string | null;
  referralReason: string | null;
  memo: string;
  calculation: {
    annualRatePercent: number;
    monthlyInstallment: number;
    debtBurdenRatio: number;
    maximumEligibleAmount: number;
    recommendedInstallment: number | null;
  } | null;
  rules: {
    rule: string;
    result: string;
    actual: string;
    limit: string;
    citation: { documentCode: string; clause: string };
  }[];
  removedAttributes: string[];
  preparedBy: string;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionComment: string | null;
  decisionClause: string | null;
}

export const SESSION_EXPIRED = 'session-expired';

export async function api<T>(path: string, session?: Session, body?: unknown, method?: string) {
  const isFile = body instanceof FormData;
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(!isFile && { 'content-type': 'application/json' }),
        ...(session && { authorization: `Bearer ${session.token}` }),
      },
      body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
    });
  } catch {
    throw new Error('Cannot reach the server. Check that it is running and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && session) {
    // The sign-in has expired: the app goes back to the sign-in screen.
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  if (!response.ok) throw new Error(data.message ?? response.statusText);
  return data as T;
}
