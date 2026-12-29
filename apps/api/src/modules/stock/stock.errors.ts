import { HttpStatus } from '@nestjs/common';
import { AppException } from '../../core/http/app-exception.js';

export interface Shortage {
  productId: string;
  name: string;
  available: number;
  requested: number;
}

/** `details` lists every product that is short, so the client can show them all at once. */
export class StockInsufficientException extends AppException {
  constructor(shortages: Shortage[]) {
    super(
      'STOCK_INSUFFICIENT',
      `Not enough stock of ${shortages.map((s) => s.name).join(', ')}`,
      HttpStatus.CONFLICT,
      shortages,
    );
  }
}

/** A line points at nothing. `details` lists the ids. */
export class ProductNotFoundException extends AppException {
  constructor(ids: string[]) {
    super(
      'PRODUCT_NOT_FOUND',
      'A chosen product does not exist',
      HttpStatus.BAD_REQUEST,
      ids.map((productId) => ({ productId })),
    );
  }
}

export class SupplierNotFoundException extends AppException {
  constructor() {
    super(
      'SUPPLIER_NOT_FOUND',
      'The chosen supplier does not exist',
      HttpStatus.BAD_REQUEST,
    );
  }
}
