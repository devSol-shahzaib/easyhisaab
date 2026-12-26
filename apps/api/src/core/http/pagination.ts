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

// The name and the id of the last row. Clients pass it back as they got it.
const nameCursorSchema = z.string().transform((value, ctx) => {
  try {
    const json: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString(),
    );
    const [name, id] = z.tuple([z.string(), z.uuid()]).parse(json);
    return { name, id };
  } catch {
    ctx.addIssue('Must be the `nextCursor` of the previous page');
    return z.NEVER;
  }
});

export const encodeNameCursor = ({ name, id }: { name: string; id: string }) =>
  Buffer.from(JSON.stringify([name, id])).toString('base64url');

/** Like `pageQuerySchema`, for lists sorted by name. */
export const namePageQuerySchema = pageQuerySchema.extend({
  cursor: nameCursorSchema
    .optional()
    .describe(
      '`meta.nextCursor` of the previous page. Leave out for the first',
    ),
});
export type NamePageQuery = z.infer<typeof namePageQuerySchema>;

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
        nextCursor: z.string().nullable().describe('Null on the last page'),
      }),
    }),
  });
