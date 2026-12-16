import { ApiOkResponse } from '@nestjs/swagger';
import { z } from 'zod';

/** Documents a 200 response as `{ data: <schema> }`, matching what ResponseInterceptor sends. */
export const ApiData = (schema: z.ZodType) =>
  ApiOkResponse({ standardSchema: z.object({ data: schema }) });
