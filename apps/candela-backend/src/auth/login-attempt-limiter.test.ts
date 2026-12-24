import { describe, expect, it } from 'vitest';
import { LoginAttemptLimiter } from './login-attempt-limiter';

function fail(limiter: LoginAttemptLimiter, times: number, email = 'a@example.com', address = '1.1.1.1') {
  let last: number | null = null;
  for (let i = 0; i < times; i += 1) last = limiter.begin(email, address);
  return last;
}

describe('LoginAttemptLimiter', () => {
  it('blocks the 11th failure and reports how long to wait', () => {
    const limiter = new LoginAttemptLimiter(() => 0);
    expect(fail(limiter, 10)).toBeNull();
    expect(limiter.begin('a@example.com', '1.1.1.1')).toBe(900);
  });

  it('does not block another account, or the same account elsewhere', () => {
    const limiter = new LoginAttemptLimiter(() => 0);
    fail(limiter, 11);
    expect(limiter.begin('b@example.com', '1.1.1.1')).toBeNull();
    expect(limiter.begin('a@example.com', '2.2.2.2')).toBeNull();
  });

  it('caps one account guessed from many addresses', () => {
    const limiter = new LoginAttemptLimiter(() => 0);
    for (let i = 0; i < 50; i += 1) expect(limiter.begin('a@example.com', `10.0.0.${i}`)).toBeNull();
    expect(limiter.begin('a@example.com', '10.0.1.1')).toBe(900);
  });

  it('starts over after a correct password', () => {
    const limiter = new LoginAttemptLimiter(() => 0);
    fail(limiter, 10);
    limiter.succeed('a@example.com', '1.1.1.1');
    expect(fail(limiter, 10)).toBeNull();
  });

  it('allows attempts again when the window passes', () => {
    let now = 0;
    const limiter = new LoginAttemptLimiter(() => now);
    fail(limiter, 11);
    now = 15 * 60 * 1000;
    expect(limiter.begin('a@example.com', '1.1.1.1')).toBeNull();
  });
});
