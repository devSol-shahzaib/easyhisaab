import {
  HttpStatus,
  StandardSchemaValidationPipe,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';
import { AppException } from './app-exception.js';

type Issues = Parameters<
  NonNullable<StandardSchemaValidationPipeOptions['exceptionFactory']>
>[0];

export function toValidationException(issues: Issues): AppException {
  const details = issues.map((issue) => ({
    path: (issue.path ?? [])
      .map((p) => (typeof p === 'object' ? p.key : p))
      .join('.'),
    message: issue.message,
  }));
  return new AppException(
    'VALIDATION_FAILED',
    'Request validation failed',
    HttpStatus.BAD_REQUEST,
    details,
  );
}

export const validationPipe = new StandardSchemaValidationPipe({
  exceptionFactory: toValidationException,
});
