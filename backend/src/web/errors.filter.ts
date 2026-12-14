import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import { DomainError } from '../domain/errors.js';

/** Turns every failure into the same shape, and never leaks internal details. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('Error');

  catch(error: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const { requestId } = http.getRequest();

    let status = 500;
    let code = 'internal_error';
    let message = 'Something went wrong';
    if (error instanceof DomainError) {
      ({ status, code, message } = error);
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      code = 'request_rejected';
      message = error.message;
    } else {
      this.logger.error(`${requestId} ${(error as Error)?.stack ?? String(error)}`);
    }

    http.getResponse().status(status).json({ error: code, message, requestId });
  }
}
