import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { map } from 'rxjs';
import { Page } from './pagination.js';

const RAW_RESPONSE = 'rawResponse';

/** Send the handler's return value as-is instead of wrapping it in `{ data }`. Only for health checks. */
export const RawResponse = () => SetMetadata(RAW_RESPONSE, true);

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const raw = this.reflector.getAllAndOverride<boolean>(RAW_RESPONSE, [
      context.getHandler(),
      context.getClass(),
    ]);
    return raw ? next.handle() : next.handle().pipe(map(wrap));
  }
}

function wrap(result: unknown) {
  return result instanceof Page
    ? { data: result.items, meta: { nextCursor: result.nextCursor } }
    : { data: result ?? null };
}
