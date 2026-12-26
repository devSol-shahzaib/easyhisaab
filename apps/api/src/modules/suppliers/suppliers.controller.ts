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
import { ApiPage } from '../../core/http/pagination.js';
import { IdempotentCreate } from '../../core/idempotency/idempotent-create.decorator.js';
import { SupplierPolicy } from './supplier.policy.js';
import {
  type CreateSupplierInput,
  createSupplierSchema,
  type SupplierQuery,
  supplierQuerySchema,
  supplierSchema,
  type UpdateSupplierInput,
  updateSupplierSchema,
} from './suppliers.schema.js';
import { SuppliersService } from './suppliers.service.js';

@ApiTags('suppliers')
@Can(SupplierPolicy, 'manage')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  /** Suppliers sorted by name. `search` narrows the list down. */
  @Get()
  @ApiPage(supplierSchema)
  async list(@Query({ schema: supplierQuerySchema }) query: SupplierQuery) {
    return (await this.suppliers.list(query)).parse(supplierSchema);
  }

  /** One supplier. */
  @Get(':id')
  @ApiData(supplierSchema)
  async get(@Param('id', { schema: z.uuid() }) id: string) {
    return supplierSchema.parse(await this.suppliers.get(id));
  }

  /** Adds a supplier. Names are unique, ignoring upper and lower case. */
  @IdempotentCreate()
  @Post()
  @ApiData(supplierSchema, HttpStatus.CREATED)
  async create(
    @Body({ schema: createSupplierSchema }) body: CreateSupplierInput,
  ) {
    return supplierSchema.parse(await this.suppliers.create(body));
  }

  /** Changes the fields that are sent. Send null to clear any field but the name. */
  @Patch(':id')
  @ApiData(supplierSchema)
  async update(
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: updateSupplierSchema }) body: UpdateSupplierInput,
  ) {
    return supplierSchema.parse(await this.suppliers.update(id, body));
  }

  /** Deletes a supplier. Its name can then be used again. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@Param('id', { schema: z.uuid() }) id: string) {
    await this.suppliers.remove(id);
  }
}
