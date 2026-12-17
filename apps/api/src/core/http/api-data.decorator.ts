import { HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { z } from 'zod';

/** Documents a success response as `{ data: <schema> }`, matching what ResponseInterceptor sends. */
export const ApiData = (
  schema: z.ZodType,
  status: HttpStatus = HttpStatus.OK,
) => ApiResponse({ status, standardSchema: z.object({ data: schema }) });
