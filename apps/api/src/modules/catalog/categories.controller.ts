import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { ApiData } from '../../core/http/api-data.decorator.js';
import {
  ApiPage,
  type NamePageQuery,
  namePageQuerySchema,
} from '../../core/http/pagination.js';
import { IdempotentCreate } from '../../core/idempotency/idempotent-create.decorator.js';
import { CatalogPolicy } from './catalog.policy.js';
import {
  categorySchema,
  type CreateCategoryInput,
  createCategorySchema,
  type UpdateCategoryInput,
  updateCategorySchema,
} from './categories.schema.js';
import { CategoriesService } from './categories.service.js';

@ApiTags('categories')
@Can(CatalogPolicy, 'manage')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  /** Every category, sorted by name. */
  @Can.Anyone()
  @Get()
  @ApiPage(categorySchema)
  async list(@Query({ schema: namePageQuerySchema }) query: NamePageQuery) {
    return (await this.categories.list(query)).parse(categorySchema);
  }

  /** Adds a category. Names are unique, ignoring upper and lower case. */
  @IdempotentCreate()
  @Post()
  @ApiData(categorySchema, HttpStatus.CREATED)
  async create(
    @Body({ schema: createCategorySchema }) body: CreateCategoryInput,
  ) {
    return categorySchema.parse(await this.categories.create(body));
  }

  /** Renames a category. */
  @Patch(':id')
  @ApiData(categorySchema)
  async update(
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: updateCategorySchema }) body: UpdateCategoryInput,
  ) {
    return categorySchema.parse(await this.categories.update(id, body));
  }

  /** Deletes a category that has no products. Its name can then be used again. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@Param('id', { schema: z.uuid() }) id: string) {
    await this.categories.remove(id);
  }
}
