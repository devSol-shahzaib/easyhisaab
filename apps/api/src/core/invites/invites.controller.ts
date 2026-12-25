import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { z } from 'zod';
import { userSchema } from '../auth/auth.schema.js';
import { ApiData } from '../http/api-data.decorator.js';
import {
  ApiPage,
  type PageQuery,
  pageQuerySchema,
} from '../http/pagination.js';
import type { User } from '../users/user.entity.js';
import { UserPolicy } from '../users/user.policy.js';
import {
  type AcceptInviteInput,
  acceptInviteSchema,
  createdInviteSchema,
  type CreateInviteInput,
  createInviteSchema,
  inviteSchema,
} from './invites.schema.js';
import { InvitesService } from './invites.service.js';

// @Can keeps staff out. The service checks which roles the user may manage, once the body or the invite is known.
@ApiTags('invites')
@Can(UserPolicy, 'manageTeam')
@Controller('invites')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  /** Invites someone to the business. Owners invite managers and staff, managers invite staff. */
  @Post()
  @ApiData(createdInviteSchema, HttpStatus.CREATED)
  async create(
    @CurrentUser() user: User,
    @Body({ schema: createInviteSchema }) body: CreateInviteInput,
  ) {
    return createdInviteSchema.parse(await this.invites.create(user, body));
  }

  /** Invites that can still be accepted, newest first. */
  @Get()
  @ApiPage(inviteSchema)
  async list(@Query({ schema: pageQuerySchema }) query: PageQuery) {
    return (await this.invites.listPending(query)).parse(inviteSchema);
  }

  /** Cancels an invite, so its token stops working. */
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async cancel(
    @CurrentUser() user: User,
    @Param('id', { schema: z.uuid() }) id: string,
  ) {
    await this.invites.cancel(user, id);
  }

  /** Creates the invited person's account. They log in afterwards like anyone else. */
  @Public()
  @Throttle({ default: { limit: 10 } })
  @Post('accept')
  @ApiData(userSchema, HttpStatus.CREATED)
  async accept(@Body({ schema: acceptInviteSchema }) body: AcceptInviteInput) {
    return userSchema.parse(await this.invites.accept(body));
  }
}
