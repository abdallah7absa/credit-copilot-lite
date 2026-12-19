/** Every expected failure has a name. The web layer turns `code` and `status` into a response. */
export abstract class DomainError extends Error {
  abstract readonly code: string;
  readonly status: number = 422;

  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class PolicyEditionNotFound extends DomainError {
  readonly code = 'policy_edition_not_found';
}

export class PolicyLimitNotFound extends DomainError {
  readonly code = 'policy_limit_not_found';
}

export class InvalidApplication extends DomainError {
  readonly code = 'invalid_application';
  override readonly status = 400;
}

export class UnverifiedExtraction extends DomainError {
  readonly code = 'unverified_extraction';
}

export class InvalidLLMOutput extends DomainError {
  readonly code = 'invalid_llm_output';
}

export class LlmUnavailable extends DomainError {
  readonly code = 'llm_unavailable';
  override readonly status = 503;
}

export class IngestionFailed extends DomainError {
  readonly code = 'ingestion_failed';
}

export class NotFound extends DomainError {
  readonly code = 'not_found';
  override readonly status = 404;
}

export class InvalidStatusChange extends DomainError {
  readonly code = 'invalid_status_change';
  override readonly status = 409;
}

export class AuthorityLimitExceeded extends DomainError {
  readonly code = 'authority_limit_exceeded';
  override readonly status = 403;
}

export class TooManyLoginAttempts extends DomainError {
  readonly code = 'too_many_login_attempts';
  override readonly status = 429;
}

export class FourEyesViolation extends DomainError {
  readonly code = 'four_eyes_violation';
  override readonly status = 403;
}

/** The same application is already being assessed, for example after a double click. */
export class AssessmentInProgress extends DomainError {
  readonly code = 'assessment_in_progress';
  override readonly status = 409;
}

/** Re-ingestion is already running; two at once would race on the vector index. */
export class IngestionInProgress extends DomainError {
  readonly code = 'ingestion_in_progress';
  override readonly status = 409;
}

/** The policy index was built with another embedding model, so searching it is meaningless. */
export class KnowledgeIndexMismatch extends DomainError {
  readonly code = 'index_mismatch';
  override readonly status = 503;
}

/**
 * Failures of the system, not of the application. They must never be saved as a decision
 * about a customer: nothing is stored and the officer is asked to try again.
 */
export const isSystemFailure = (error: unknown) =>
  error instanceof LlmUnavailable || error instanceof KnowledgeIndexMismatch;
