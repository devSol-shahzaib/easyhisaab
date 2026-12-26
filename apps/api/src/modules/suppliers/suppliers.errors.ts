import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../core/http/app-exception.js';

export class SupplierNameTakenException extends AppException {
  constructor() {
    super(
      'SUPPLIER_NAME_TAKEN',
      'A supplier with this name already exists',
      HttpStatus.CONFLICT,
    );
  }
}
