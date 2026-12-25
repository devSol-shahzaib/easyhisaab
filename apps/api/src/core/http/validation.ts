import {
  HttpStatus,
  StandardSchemaValidationPipe,
  type StandardSchemaValidationPipeOptions,
} from '@nestjs/common';
import { z } from 'zod';
import { AppException } from './app-exception.js';

// Zod's own message quotes each option, which JSON then escapes as \"manager\".
z.config({
  customError: (issue) =>
    issue.code === 'invalid_value'
      ? `Must be one of: ${issue.values.join(', ')}`
      : undefined,
});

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
