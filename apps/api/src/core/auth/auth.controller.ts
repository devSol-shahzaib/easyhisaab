import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { ApiData } from '../http/api-data.decorator.js';
import type { User } from '../users/user.entity.js';
import {
  type LoginInput,
  loginResultSchema,
  loginSchema,
  meSchema,
  refreshResultSchema,
} from './auth.schema.js';
import { AuthService } from './auth.service.js';
import { RefreshCookie } from './refresh-cookie.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly cookie: RefreshCookie,
  ) {}

  /** Exchanges an email and password for an access token, and sets the refresh token cookie. */
  @Public()
  @Throttle({ default: { limit: 10 } })
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiData(loginResultSchema)
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { refreshToken, ...result } = await this.auth.login(body);
    this.cookie.set(res, refreshToken);
    return result;
  }

  /** Exchanges the refresh token cookie for a new access token and a new cookie. */
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiData(refreshResultSchema)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { refreshToken, ...result } = await this.auth.refresh(
      this.cookie.read(req),
    );
    this.cookie.set(res, refreshToken);
    return result;
  }

  /** Ends the login the cookie belongs to and clears the cookie. */
  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie.read(req));
    this.cookie.clear(res);
  }

  /** The signed-in user and their business. */
  @Can.Anyone()
  @Get('me')
  @ApiData(meSchema)
  me(@CurrentUser() user: User) {
    return this.auth.me(user);
  }
}
