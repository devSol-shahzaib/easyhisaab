import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { ApiData } from '../../core/http/api-data.decorator.js';
import { ApiPage } from '../../core/http/pagination.js';
import { IdempotentCreate } from '../../core/idempotency/idempotent-create.decorator.js';
import type { User } from '../../core/users/user.entity.js';
import { StockPolicy } from './stock.policy.js';
import {
  type MovementQuery,
  movementQuerySchema,
  movementSchema,
  type RecordMovementsInput,
  recordMovementsSchema,
} from './stock.schema.js';
import { StockService } from './stock.service.js';

@ApiTags('stock')
@Controller('stock-movements')
export class StockController {
  constructor(private readonly stock: StockService) {}

  /** Every change to the stock, newest first. */
  @Can(StockPolicy, 'readHistory')
  @Get()
  @ApiPage(movementSchema)
  async list(@Query({ schema: movementQuerySchema }) query: MovementQuery) {
    return (await this.stock.list(query)).parse(movementSchema);
  }

  /**
   * Records stock coming in or going out, all lines or none. Staff can record sales and customer returns.
   * A sale is saved with the product's current sale price.
   */
  // The service checks who may record which type.
  @Can.Anyone()
  // Several tills in one shop share an IP address.
  @Throttle({ default: { limit: 120 } })
  @IdempotentCreate()
  @Post()
  @ApiData(z.array(movementSchema), HttpStatus.CREATED)
  async record(
    @CurrentUser() user: User,
    @Body({ schema: recordMovementsSchema }) body: RecordMovementsInput,
  ) {
    return z.array(movementSchema).parse(await this.stock.record(user, body));
  }
}
