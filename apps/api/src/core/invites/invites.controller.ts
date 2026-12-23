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
  Res,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { loginResultSchema } from '../auth/auth.schema.js';
import { RefreshCookie } from '../auth/refresh-cookie.js';
import { ApiData } from '../http/api-data.decorator.js';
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
  constructor(
    private readonly invites: InvitesService,
    private readonly cookie: RefreshCookie,
  ) {}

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
  @ApiData(z.array(inviteSchema))
  async list() {
    return z.array(inviteSchema).parse(await this.invites.listPending());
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

  /** Creates the invited person's account and signs them in. */
  @Public()
  @Post('accept')
  @ApiData(loginResultSchema, HttpStatus.CREATED)
  async accept(
    @Body({ schema: acceptInviteSchema }) body: AcceptInviteInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { refreshToken, ...result } = await this.invites.accept(body);
    this.cookie.set(res, refreshToken);
    return result;
  }
}
