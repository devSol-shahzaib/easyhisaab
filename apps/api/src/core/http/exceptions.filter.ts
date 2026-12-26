import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppException } from './app-exception.js';

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

// Errors from Express middleware (body-parser, etc.) follow the http-errors shape.
interface ExposedHttpError {
  status: number;
  expose: true;
  message: string;
}

function isExposedHttpError(e: unknown): e is ExposedHttpError {
  return (
    typeof e === 'object' &&
    e !== null &&
    (e as ExposedHttpError).expose === true &&
    typeof (e as ExposedHttpError).status === 'number'
  );
}

/** Some packages, such as `@nestjs/idempotency`, put a code of their own in the response. */
function ownCode(e: unknown): string | undefined {
  if (!(e instanceof HttpException)) return undefined;
  const response = e.getResponse() as string | { code?: unknown };
  if (typeof response === 'string') return undefined;
  return typeof response.code === 'string' ? response.code : undefined;
}

export function toErrorResponse(exception: unknown): {
  status: number;
  body: ErrorBody;
} {
  if (exception instanceof AppException) {
    const { code, message, details } = exception;
    return {
      status: exception.getStatus(),
      body: { error: { code, message, details } },
    };
  }
  if (exception instanceof HttpException || isExposedHttpError(exception)) {
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : exception.status;
    // HTTP calls a 401 "Unauthorized", but it means nobody is signed in.
    const code =
      ownCode(exception) ??
      (status === 401
        ? 'UNAUTHENTICATED'
        : (HttpStatus[status] ?? 'HTTP_ERROR'));
    return { status, body: { error: { code, message: exception.message } } };
  }
  // Anything else is a bug: never leak its message or stack to the client.
  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    },
  };
}

@Catch()
export class ExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const { status, body } = toErrorResponse(exception);
    if (status >= 500) this.logger.error(exception);
    host.switchToHttp().getResponse<Response>().status(status).json(body);
  }
}
