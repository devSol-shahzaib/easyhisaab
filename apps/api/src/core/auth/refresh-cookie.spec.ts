import type { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import type { Env } from '../config/env.js';
import { RefreshCookie } from './refresh-cookie.js';

describe('RefreshCookie', () => {
  it.each([
    ['production', true],
    ['development', false],
  ])('in %s sets secure to %s', (env, secure) => {
    const config = { get: () => env } as unknown as ConfigService<Env, true>;
    const cookie = vi.fn();
    new RefreshCookie(config).set({ cookie } as unknown as Response, 'token');
    expect(cookie).toHaveBeenCalledWith(
      'refresh_token',
      'token',
      expect.objectContaining({ secure, httpOnly: true, sameSite: 'strict' }),
    );
  });
});
