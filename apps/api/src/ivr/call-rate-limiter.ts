const WINDOW_MS = 10_000;

/**
 * Caps the requests of one call in a 10-second window. A real call makes a request every few
 * seconds; a call far above that is a fault or an attack. Kept in memory: a restart forgets the
 * counts, which is harmless.
 */
export class CallRateLimiter {
  private readonly hits = new Map<string, { start: number; count: number }>();
  private lastSweep = 0;

  constructor(private readonly limit: number) {}

  /** True if this request is within the limit. */
  allow(callId: string, now: number = Date.now()): boolean {
    this.sweep(now);
    const h = this.hits.get(callId);
    if (!h || now - h.start >= WINDOW_MS) {
      this.hits.set(callId, { start: now, count: 1 });
      return true;
    }
    h.count += 1;
    return h.count <= this.limit;
  }

  private sweep(now: number): void {
    if (now - this.lastSweep < WINDOW_MS) return;
    this.lastSweep = now;
    for (const [k, h] of this.hits) if (now - h.start >= WINDOW_MS) this.hits.delete(k);
  }
}
