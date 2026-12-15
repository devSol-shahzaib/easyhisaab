import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applies defaults and coerces PORT to a number', () => {
    expect(validateEnv({ PORT: '4000' })).toEqual({
      NODE_ENV: 'development',
      PORT: 4000,
      LOG_LEVEL: 'info',
    });
  });

  it('lists every invalid variable', () => {
    expect(() => validateEnv({ PORT: 'abc', NODE_ENV: 'staging' })).toThrow(
      /PORT[\s\S]*NODE_ENV|NODE_ENV[\s\S]*PORT/,
    );
  });
});
