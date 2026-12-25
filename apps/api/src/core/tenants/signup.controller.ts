import { Public } from '@nestjs/authentication';
import { Body, Controller, HttpStatus, Post, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { RefreshCookie } from '../auth/refresh-cookie.js';
import { ApiData } from '../http/api-data.decorator.js';
import {
  type SignupInput,
  signupResultSchema,
  signupSchema,
} from './signup.schema.js';
import { SignupService } from './signup.service.js';

@ApiTags('auth')
@Controller('signup')
export class SignupController {
  constructor(
    private readonly signupService: SignupService,
    private readonly cookie: RefreshCookie,
  ) {}

  /** Registers a business and its owner account, and signs the owner in. */
  @Public()
  @Throttle({ default: { limit: 5 } })
  @Post()
  @ApiData(signupResultSchema, HttpStatus.CREATED)
  async signup(
    @Body({ schema: signupSchema }) body: SignupInput,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { refreshToken, ...result } = await this.signupService.signup(body);
    this.cookie.set(res, refreshToken);
    return result;
  }
}
