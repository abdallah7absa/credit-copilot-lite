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
