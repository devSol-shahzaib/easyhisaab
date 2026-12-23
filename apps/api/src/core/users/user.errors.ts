import { HttpStatus } from '@nestjs/common';
import { AppException } from '../http/app-exception.js';

/** An email can have only one account across all businesses. */
export class EmailTakenException extends AppException {
  constructor() {
    super(
      'EMAIL_TAKEN',
      'An account with this email already exists',
      HttpStatus.CONFLICT,
    );
  }
}
