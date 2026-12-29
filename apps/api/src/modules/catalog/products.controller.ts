import { CurrentUser } from '@nestjs/authentication';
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
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ApiData } from '../../core/http/api-data.decorator.js';
import { ApiPage } from '../../core/http/pagination.js';
import { IdempotentCreate } from '../../core/idempotency/idempotent-create.decorator.js';
import type { User } from '../../core/users/user.entity.js';
import { CatalogPolicy } from './catalog.policy.js';
import {
  type CreateProductInput,
  createProductSchema,
  type ProductQuery,
  productQuerySchema,
  productSchema,
  staffProductSchema,
  type UpdateProductInput,
  updateProductSchema,
} from './products.schema.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@Can(CatalogPolicy, 'manage')
@Controller('products')
export class ProductsController {
  constructor(
    private readonly products: ProductsService,
    private readonly policy: CatalogPolicy,
  ) {}

  /** Products sorted by name, with how much is in stock. `search`, `barcode` and `categoryId` narrow the list down. */
  @Can.Anyone()
  // Searching while typing and scanning at a till take more than the default, and a shop shares one IP address.
  @Throttle({ default: { limit: 120 } })
  @Get()
  @ApiPage(productSchema)
  async list(
    @CurrentUser() user: User,
    @Query({ schema: productQuerySchema }) query: ProductQuery,
  ) {
    return (await this.products.list(query)).parse(this.schemaFor(user));
  }

  /** One product. */
  @Can.Anyone()
  @Get(':id')
  @ApiData(productSchema)
  async get(
    @CurrentUser() user: User,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    return this.schemaFor(user).parse(await this.products.get(id));
  }

  /** Adds a product. The SKU, and the barcode if it has one, must be unique in the business. */
  @IdempotentCreate()
  @Post()
  @ApiData(productSchema, HttpStatus.CREATED)
  async create(
    @Body({ schema: createProductSchema }) body: CreateProductInput,
  ) {
    return productSchema.parse(await this.products.create(body));
  }

  /** Changes the fields that are sent. Send null to clear the barcode or the category. The unit can't change once the product has stock movements. */
  @Patch(':id')
  @ApiData(productSchema)
  async update(
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: updateProductSchema }) body: UpdateProductInput,
  ) {
    return productSchema.parse(await this.products.update(id, body));
  }

  /** Deletes a product that has no stock left. Its SKU and barcode can then be used again. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@Param('id', { schema: z.uuid() }) id: string) {
    await this.products.remove(id);
  }

  private schemaFor(user: User) {
    return this.policy.manage(user) ? productSchema : staffProductSchema;
  }
}
