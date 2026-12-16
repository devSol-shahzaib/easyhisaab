import { HttpException, HttpStatus } from '@nestjs/common';

/** A failure the client is expected to handle, identified by a stable `code` such as `STOCK_INSUFFICIENT`. */
export class AppException extends HttpException {
  constructor(
    readonly code: string,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
  ) {
    super(message, status);
  }
}
