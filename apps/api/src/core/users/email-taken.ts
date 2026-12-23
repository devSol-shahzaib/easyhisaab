import { HttpStatus } from '@nestjs/common';
import { AppException } from '../http/app-exception.js';

export const emailTaken = () =>
  new AppException(
    'EMAIL_TAKEN',
    'An account with this email already exists',
    HttpStatus.CONFLICT,
  );
