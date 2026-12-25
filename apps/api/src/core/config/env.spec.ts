import { validateEnv } from './env.js';

const DATABASE_URL = 'postgres://u:p@localhost:5432/db';
const JWT_SECRET = 'x'.repeat(32);

describe('validateEnv', () => {
  it('applies defaults and coerces PORT to a number', () => {
    expect(validateEnv({ PORT: '4000', DATABASE_URL, JWT_SECRET })).toEqual({
      NODE_ENV: 'development',
      DATABASE_URL,
      JWT_SECRET,
      PORT: 4000,
      TRUST_PROXY: 0,
      LOG_LEVEL: 'info',
    });
  });

  it('lists every invalid variable', () => {
    expect(() =>
      validateEnv({ PORT: 'abc', NODE_ENV: 'staging', DATABASE_URL }),
    ).toThrow(/PORT[\s\S]*NODE_ENV|NODE_ENV[\s\S]*PORT/);
  });

  it('requires a postgres DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
    expect(() => validateEnv({ DATABASE_URL: 'mysql://u:p@host/db' })).toThrow(
      /DATABASE_URL/,
    );
    expect(
      validateEnv({ DATABASE_URL: 'postgresql://u:p@host/db', JWT_SECRET })
        .DATABASE_URL,
    ).toBe('postgresql://u:p@host/db');
  });

  it('requires a JWT_SECRET of at least 32 characters', () => {
    expect(() => validateEnv({ DATABASE_URL })).toThrow(/JWT_SECRET/);
    expect(() =>
      validateEnv({ DATABASE_URL, JWT_SECRET: 'x'.repeat(31) }),
    ).toThrow(/JWT_SECRET/);
  });
});
