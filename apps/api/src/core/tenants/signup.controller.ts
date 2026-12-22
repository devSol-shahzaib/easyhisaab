import { Public } from '@nestjs/authentication';
import { Body, Controller, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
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
  constructor(private readonly signupService: SignupService) {}

  /** Registers a business and its owner account, and signs the owner in. */
  @Public()
  @Post()
  @ApiData(signupResultSchema, HttpStatus.CREATED)
  signup(@Body({ schema: signupSchema }) body: SignupInput) {
    return this.signupService.signup(body);
  }
}
