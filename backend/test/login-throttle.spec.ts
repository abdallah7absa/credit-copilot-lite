import { LoginThrottle } from '../src/application/login-throttle.js';
import { TooManyLoginAttempts } from '../src/domain/errors.js';

const MINUTE = 60_000;

function throttleAt(start = 0) {
  const clock = { now: start };
  const throttle = new LoginThrottle(
    { maxFailures: 3, windowMs: 10 * MINUTE, lockMs: 15 * MINUTE, maxTracked: 2 },
    () => clock.now,
  );
  return { throttle, clock };
}

const fail = (throttle: LoginThrottle, username: string, times: number) => {
  for (let i = 0; i < times; i++) throttle.recordFailure(username);
};

describe('LoginThrottle', () => {
  it('locks a username after too many failures, then unlocks it', () => {
    const { throttle, clock } = throttleAt();
    fail(throttle, 'credit.officer', 2);
    expect(() => throttle.check('credit.officer')).not.toThrow();

    expect(throttle.recordFailure('credit.officer').attemptsLeft).toBe(0);
    expect(() => throttle.check('credit.officer')).toThrow(TooManyLoginAttempts);
    expect(() => throttle.check('CREDIT.OFFICER')).toThrow('Try again in 15 minutes');

    clock.now += 15 * MINUTE;
    expect(() => throttle.check('credit.officer')).not.toThrow();
    expect(throttle.recordFailure('credit.officer')).toEqual({ failures: 1, attemptsLeft: 2 });
  });

  it('forgets failures outside the window and after a success', () => {
    const { throttle, clock } = throttleAt();
    fail(throttle, 'loan.officer', 2);
    clock.now += 11 * MINUTE;
    expect(throttle.recordFailure('loan.officer').failures).toBe(1);

    throttle.recordSuccess('loan.officer');
    expect(throttle.recordFailure('loan.officer').failures).toBe(1);
  });

  it('keeps one username from locking another, and bounds what it remembers', () => {
    const { throttle } = throttleAt();
    fail(throttle, 'a', 3);
    expect(() => throttle.check('b')).not.toThrow();

    // Only two usernames are tracked here: a third one pushes out the oldest.
    fail(throttle, 'b', 1);
    fail(throttle, 'c', 1);
    expect(() => throttle.check('a')).not.toThrow();
  });
});
