import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../core/http/app-exception.js';

export class CategoryNameTakenException extends AppException {
  constructor() {
    super(
      'CATEGORY_NAME_TAKEN',
      'A category with this name already exists',
      HttpStatus.CONFLICT,
    );
  }
}
