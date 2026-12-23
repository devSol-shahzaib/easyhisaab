import { HttpStatus } from '@nestjs/common';
import { AppException } from '../http/app-exception.js';

/** Shared by every feature. Another tenant's row gives the same answer as one that doesn't exist. */
export class EntityNotFoundException extends AppException {
  constructor(entity: string) {
    super('NOT_FOUND', `${entity} not found`, HttpStatus.NOT_FOUND);
  }
}

export class EntityExistsException extends AppException {
  constructor(entity: string) {
    super('ALREADY_EXISTS', `${entity} already exists`, HttpStatus.CONFLICT);
  }
}
