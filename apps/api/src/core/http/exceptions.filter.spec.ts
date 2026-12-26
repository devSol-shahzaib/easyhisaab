import {
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { z } from 'zod';
import { AppException } from './app-exception.js';
import { toErrorResponse } from './exceptions.filter.js';
import { toValidationException } from './validation.js';

describe('toErrorResponse', () => {
  it('keeps the code, message and details of an AppException', () => {
    const e = new AppException(
      'STOCK_INSUFFICIENT',
      'Not enough stock',
      HttpStatus.CONFLICT,
      { sku: 'A1' },
    );
    expect(toErrorResponse(e)).toEqual({
      status: 409,
      body: {
        error: {
          code: 'STOCK_INSUFFICIENT',
          message: 'Not enough stock',
          details: { sku: 'A1' },
        },
      },
    });
  });

  it('derives the code from the status of a Nest HttpException', () => {
    expect(toErrorResponse(new NotFoundException('Product not found'))).toEqual(
      {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Product not found' } },
      },
    );
  });

  it('keeps the code a package put in its HttpException', () => {
    const e = new HttpException(
      { code: 'IDEMPOTENCY_KEY_REUSED', message: 'Key already used' },
      422,
    );
    expect(toErrorResponse(e).body.error).toEqual({
      code: 'IDEMPOTENCY_KEY_REUSED',
      message: 'Key already used',
    });
  });

  it('calls a 401 UNAUTHENTICATED', () => {
    expect(toErrorResponse(new UnauthorizedException()).body.error.code).toBe(
      'UNAUTHENTICATED',
    );
  });

  it('passes through exposed http-errors from Express middleware', () => {
    const e = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
    });
    expect(toErrorResponse(e).body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(toErrorResponse(e).status).toBe(413);
  });

  it('hides the message of unexpected errors behind INTERNAL_ERROR', () => {
    const result = toErrorResponse(
      new Error('connection string postgres://secret'),
    );
    expect(result.status).toBe(500);
    expect(result.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' },
    });
  });

  it('does not trust a non-exposed error that carries a status', () => {
    const e = Object.assign(new Error('internal detail'), {
      status: 400,
      expose: false,
    });
    expect(toErrorResponse(e).status).toBe(500);
  });
});

describe('toValidationException', () => {
  it('flattens issue paths into dotted strings', () => {
    const e = toValidationException([
      { message: 'Required', path: ['items', 0, { key: 'sku' }] },
      { message: 'Invalid body' },
    ]);
    expect(e.code).toBe('VALIDATION_FAILED');
    expect(e.getStatus()).toBe(400);
    expect(e.details).toEqual([
      { path: 'items.0.sku', message: 'Required' },
      { path: '', message: 'Invalid body' },
    ]);
  });

  it('lists the allowed options without quotes', () => {
    const result = z.enum(['manager', 'staff']).safeParse('owner');
    expect(result.error?.issues[0]?.message).toBe(
      'Must be one of: manager, staff',
    );
  });
});
