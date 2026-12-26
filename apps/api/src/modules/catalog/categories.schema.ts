import { z } from 'zod';

export const categorySchema = z.object({ id: z.uuid(), name: z.string() });

export const updateCategorySchema = z.object({
  name: z.string().trim().min(1).max(100),
});
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;

export const createCategorySchema = updateCategorySchema.extend({
  id: z
    .uuid()
    .optional()
    .describe('Send your own id for a category created offline'),
});
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
