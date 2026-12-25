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
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { userSchema } from '../auth/auth.schema.js';
import { ApiData } from '../http/api-data.decorator.js';
import {
  ApiPage,
  type PageQuery,
  pageQuerySchema,
} from '../http/pagination.js';
import type { User } from './user.entity.js';
import { UserPolicy } from './user.policy.js';
import { type ChangeRoleInput, changeRoleSchema } from './users.schema.js';
import { UsersService } from './users.service.js';

// @Can keeps staff out. The service checks the target's role once the user is loaded.
@ApiTags('users')
@Can(UserPolicy, 'manageTeam')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Everyone in the business, oldest first. */
  @Get()
  @ApiPage(userSchema)
  async list(@Query({ schema: pageQuerySchema }) query: PageQuery) {
    return (await this.users.list(query)).parse(userSchema);
  }

  /** Makes a staff member a manager, or the other way round. Owner only. */
  @Patch(':id')
  @ApiData(userSchema)
  async changeRole(
    @CurrentUser() user: User,
    @Param('id', { schema: z.uuid() }) id: string,
    @Body({ schema: changeRoleSchema }) body: ChangeRoleInput,
  ) {
    return userSchema.parse(await this.users.changeRole(user, id, body));
  }

  /** Removes someone and signs them out everywhere. Owners remove managers and staff, managers remove staff. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(
    @CurrentUser() user: User,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    await this.users.remove(user, id);
  }
}
