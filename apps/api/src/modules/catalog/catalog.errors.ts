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

export class CategoryInUseException extends AppException {
  constructor() {
    super(
      'CATEGORY_IN_USE',
      'Move or delete the products in this category first',
      HttpStatus.CONFLICT,
    );
  }
}

/** The `categoryId` of a product points at nothing. The product itself was found, so this is no 404. */
export class CategoryNotFoundException extends AppException {
  constructor() {
    super(
      'CATEGORY_NOT_FOUND',
      'The chosen category does not exist',
      HttpStatus.BAD_REQUEST,
    );
  }
}

export class SkuTakenException extends AppException {
  constructor() {
    super(
      'SKU_TAKEN',
      'A product with this SKU already exists',
      HttpStatus.CONFLICT,
    );
  }
}

export class BarcodeTakenException extends AppException {
  constructor() {
    super(
      'BARCODE_TAKEN',
      'A product with this barcode already exists',
      HttpStatus.CONFLICT,
    );
  }
}

export class ProductHasStockException extends AppException {
  constructor() {
    super(
      'PRODUCT_HAS_STOCK',
      'This product still has stock. Bring it to zero first',
      HttpStatus.CONFLICT,
    );
  }
}

/** The quantities in the stock history would mean something else in another unit. */
export class ProductUnitLockedException extends AppException {
  constructor() {
    super(
      'PRODUCT_UNIT_LOCKED',
      'The unit can’t change once the product has stock movements',
      HttpStatus.CONFLICT,
    );
  }
}

/** Half a kilo exists, half a piece does not. */
export class WholeQuantityException extends AppException {
  constructor() {
    super(
      'QUANTITY_NOT_WHOLE',
      'This unit is counted in whole numbers',
      HttpStatus.BAD_REQUEST,
    );
  }
}
