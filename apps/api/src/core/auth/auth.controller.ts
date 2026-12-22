import { CurrentUser, Public } from '@nestjs/authentication';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ApiData } from '../http/api-data.decorator.js';
import type { User } from '../users/user.entity.js';
import {
  type LoginInput,
  loginResultSchema,
  loginSchema,
  meSchema,
} from './auth.schema.js';
import { AuthService } from './auth.service.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Exchanges an email and password for an access token. */
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiData(loginResultSchema)
  login(@Body({ schema: loginSchema }) body: LoginInput) {
    return this.auth.login(body);
  }

  /** The signed-in user and their business. */
  @Get('me')
  @ApiData(meSchema)
  me(@CurrentUser() user: User) {
    return this.auth.me(user);
  }
}
