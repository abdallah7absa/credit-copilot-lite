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
  status: 'pending_approval' | 'approved' | 'rejected' | 'issued' | 'superseded';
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

/** A failed request, with the API's error code so a screen can react to it. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

/** AI work can take a while; anything slower than this is treated as lost. */
const TIMEOUT_MS = 120_000;

/** Plain-language messages for the failures an officer can act on. */
const MESSAGES: Record<string, string> = {
  llm_unavailable:
    'The AI service is not responding right now. Nothing was saved. Please try again in a minute.',
  index_mismatch:
    'The policy library needs to be re-ingested before questions can be answered. Ask a credit officer to press Re-ingest.',
  assessment_in_progress:
    'This application is already being assessed. Wait for that result instead of starting another.',
  ingestion_in_progress: 'Re-ingestion is already running. Try again when it finishes.',
};

export async function api<T>(path: string, session?: Session, body?: unknown, method?: string) {
  const isFile = body instanceof FormData;
  if (!navigator.onLine) {
    throw new ApiError('You are offline. Check your connection and try again.', 0, 'offline');
  }
  let response: Response;
  try {
    response = await fetch(`/api/${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: {
        ...(!isFile && { 'content-type': 'application/json' }),
        ...(session && { authorization: `Bearer ${session.token}` }),
      },
      body: body === undefined ? undefined : isFile ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    if ((error as Error).name === 'TimeoutError') {
      throw new ApiError(
        'The request took too long. If you were assessing, check the Decisions page before trying again: the result may have been saved.',
        0,
        'timeout',
      );
    }
    throw new ApiError(
      'Cannot reach the server. Check that it is running and try again.',
      0,
      'network',
    );
  }
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && session) {
    // The sign-in has expired: the app goes back to the sign-in screen.
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  if (!response.ok) {
    const code = data.error ?? 'unknown';
    const reference = data.requestId ? ` (reference ${String(data.requestId).slice(0, 8)})` : '';
    const message =
      MESSAGES[code] ??
      (response.status >= 500
        ? `Something went wrong on the server${reference}. Nothing was changed; please try again.`
        : (data.message ?? response.statusText));
    throw new ApiError(message, response.status, code);
  }
  return data as T;
}
