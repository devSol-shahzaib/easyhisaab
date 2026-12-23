import { HttpStatus } from '@nestjs/common';
import { AppException } from '../http/app-exception.js';

/** Says the same for an unknown email and a wrong password, so it doesn't reveal which emails exist. */
export class InvalidCredentialsException extends AppException {
  constructor() {
    super(
      'INVALID_CREDENTIALS',
      'Wrong email or password',
      HttpStatus.UNAUTHORIZED,
    );
  }
}

export class RefreshTokenInvalidException extends AppException {
  constructor() {
    super(
      'REFRESH_TOKEN_INVALID',
      'Your session has ended, log in again',
      HttpStatus.UNAUTHORIZED,
    );
  }
}
