import { HttpStatus } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { z } from 'zod';

/** Query of every list route. Extend it to add filters. */
export const pageQuerySchema = z.object({
  cursor: z
    .uuid()
    .optional()
    .describe(
      '`meta.nextCursor` of the previous page. Leave out for the first',
    ),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type PageQuery = z.infer<typeof pageQuerySchema>;

/** One page of a list. ResponseInterceptor sends it as `{ data, meta: { nextCursor } }`. */
export class Page<T> {
  constructor(
    readonly items: T[],
    /** Null on the last page. */
    readonly nextCursor: string | null,
  ) {}

  /** The same page with each item passed through its response schema. */
  parse<S extends z.ZodType>(schema: S) {
    return new Page(z.array(schema).parse(this.items), this.nextCursor);
  }
}

/** Documents a paged list, like `@ApiData()` does for everything else. */
export const ApiPage = (item: z.ZodType) =>
  ApiResponse({
    status: HttpStatus.OK,
    standardSchema: z.object({
      data: z.array(item),
      meta: z.object({
        nextCursor: z.uuid().nullable().describe('Null on the last page'),
      }),
    }),
  });
