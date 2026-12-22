import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { Env } from '../config/env.js';

export const REFRESH_TOKEN_DAYS = 30;
const NAME = 'refresh_token';

/** The refresh token travels only in this cookie, so page scripts can never read it. */
@Injectable()
export class RefreshCookie {
  private readonly options: CookieOptions;

  constructor(config: ConfigService<Env, true>) {
    this.options = {
      httpOnly: true,
      sameSite: 'strict',
      // Only refresh and logout read it, so other requests don't carry it.
      path: '/api/v1/auth',
      secure: config.get('NODE_ENV', { infer: true }) === 'production',
    };
  }

  read(req: Request): string {
    const value = (req.cookies as Record<string, unknown>)[NAME];
    // cookie-parser turns values starting with "j:" into objects.
    return typeof value === 'string' ? value : '';
  }

  set(res: Response, token: string) {
    res.cookie(NAME, token, {
      ...this.options,
      maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000,
    });
  }

  clear(res: Response) {
    res.clearCookie(NAME, this.options);
  }
}
