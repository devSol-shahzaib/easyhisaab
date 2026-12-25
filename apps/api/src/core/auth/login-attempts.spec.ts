import { TooManyLoginsException } from './auth.errors.js';
import { LoginAttempts } from './login-attempts.js';

const minute = 60_000;

describe('LoginAttempts', () => {
  let attempts: LoginAttempts;
  const fail = (times: number, email = 'a@a.pk') => {
    for (let i = 0; i < times; i++) attempts.start(email);
  };

  beforeEach(() => {
    vi.useFakeTimers();
    attempts = new LoginAttempts();
  });
  afterEach(() => vi.useRealTimers());

  it('refuses the 11th attempt, for that email only', () => {
    fail(10);
    expect(() => fail(1)).toThrow(TooManyLoginsException);
    expect(() => fail(1, 'b@a.pk')).not.toThrow();
  });

  it('allows attempts again 15 minutes after the first, however often it was tried', () => {
    fail(1);
    vi.advanceTimersByTime(10 * minute);
    fail(9);
    fail(1, 'b@a.pk');
    try {
      fail(1);
      expect.unreachable();
    } catch (e) {
      expect((e as TooManyLoginsException).details).toEqual({
        retryAfterSeconds: 300,
      });
    }
    vi.advanceTimersByTime(5 * minute - 1);
    expect(() => fail(1)).toThrow(TooManyLoginsException);
    vi.advanceTimersByTime(1);
    expect(() => fail(10)).not.toThrow();
  });

  it('starts over after a login that worked', () => {
    fail(10);
    attempts.succeed('a@a.pk');
    expect(() => fail(10)).not.toThrow();
  });
});
