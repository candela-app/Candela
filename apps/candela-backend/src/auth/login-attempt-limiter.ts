const WINDOW_MS = 15 * 60 * 1000;
const MAX_TRACKED_KEYS = 10_000;

/**
 * Failed sign-ins allowed per 15 minutes.
 * The website proxies API calls, so many people can share one address: the address limit is
 * deliberately high, and the tight limit applies to one account from one address.
 */
const LIMITS = { accountAndAddress: 10, account: 50, address: 200 } as const;

type Entry = { count: number; resetAt: number };

/**
 * Slows down password guessing. Counts live in this process, so they reset on restart.
 * TODO: move to a shared store before running more than one backend instance.
 */
export class LoginAttemptLimiter {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  /**
   * Counts an attempt before the password is checked, so parallel guesses cannot slip through.
   * Returns the seconds to wait when blocked, otherwise null.
   */
  begin(email: string, address: string): number | null {
    const now = this.now();
    this.prune(now);
    const keys = this.keys(email, address);
    const blocked = keys
      .map(({ key, limit }) => ({ entry: this.live(key, now), limit }))
      .filter(({ entry, limit }) => entry !== null && entry.count >= limit);
    if (blocked.length > 0) {
      return Math.max(...blocked.map(({ entry }) => Math.ceil((entry!.resetAt - now) / 1000)));
    }
    for (const { key } of keys) {
      const entry = this.live(key, now);
      if (entry) entry.count += 1;
      else this.entries.set(key, { count: 1, resetAt: now + WINDOW_MS });
    }
    return null;
  }

  /** A correct password clears this person's count and gives back the shared ones. */
  succeed(email: string, address: string): void {
    const [own, ...shared] = this.keys(email, address);
    this.entries.delete(own.key);
    for (const { key } of shared) {
      const entry = this.entries.get(key);
      if (entry) entry.count = Math.max(0, entry.count - 1);
    }
  }

  private keys(email: string, address: string) {
    return [
      { key: `both:${address}|${email}`, limit: LIMITS.accountAndAddress },
      { key: `account:${email}`, limit: LIMITS.account },
      { key: `address:${address}`, limit: LIMITS.address },
    ];
  }

  private live(key: string, now: number): Entry | null {
    const entry = this.entries.get(key);
    return entry && entry.resetAt > now ? entry : null;
  }

  private prune(now: number): void {
    if (this.entries.size < MAX_TRACKED_KEYS) return;
    for (const [key, entry] of this.entries) {
      if (entry.resetAt <= now) this.entries.delete(key);
    }
    // Still full: drop the oldest so memory stays bounded.
    for (const key of this.entries.keys()) {
      if (this.entries.size < MAX_TRACKED_KEYS) break;
      this.entries.delete(key);
    }
  }
}
