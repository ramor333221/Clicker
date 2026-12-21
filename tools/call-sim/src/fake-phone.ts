import { parseYemotResponse, type ParsedResponse } from '@klikerim/yemot';
import { randomUUID } from 'node:crypto';

export interface FakePhoneOptions {
  baseUrl: string;
  token: string;
  /** Caller ID; null for a hidden number. */
  phone: string | null;
  /** Yemot's call ID; a redial gets a new one. */
  callId?: string;
  dialled?: string;
  /**
   * Re-sends a request this many times when the server cannot be reached or answers 5xx (a
   * restart), as Yemot does. Default 0: the first failure throws.
   */
  retries?: number;
  retryDelayMs?: number;
  /** Called after every request with its duration; `retried` counts the extra attempts. */
  onRequest?: (info: { ms: number; ok: boolean; retried: number }) => void;
}

/**
 * Plays the part of Yemot for one call: keeps the values collected so far, sends them on
 * every step, and reads the reply to know what the caller hears and may press next.
 */
export class FakePhone {
  readonly callId: string;
  private readonly values: Record<string, string> = {};
  last: ParsedResponse | null = null;
  /** Everything the caller has heard in this call. */
  readonly transcript: string[] = [];

  constructor(private readonly opts: FakePhoneOptions) {
    this.callId = opts.callId ?? randomUUID().replace(/-/g, '').slice(0, 16);
  }

  /** Dials in: the first request of the call. */
  dial(): Promise<ParsedResponse> {
    return this.send();
  }

  /** Dials in and, on a first call, says a name when asked to. Then the PIN is expected. */
  async dialIn(): Promise<ParsedResponse> {
    const r = await this.dial();
    return r.read?.record ? this.record() : r;
  }

  /**
   * Answers the pending read with keys. After a PIN that joins a game, says a name when asked,
   * unless `sayName` is false (the test then answers the recording itself).
   */
  async press(digits: string, opts: { sayName?: boolean } = {}): Promise<ParsedResponse> {
    const read = this.requireRead();
    this.values[read.name] = digits;
    const r = await this.send();
    if (!(read.name.startsWith('pin') && r.read?.record) || opts.sayName === false) return r;
    // Joined: the game asks for a name. Say it, and keep what was heard on both replies.
    const after = await this.record();
    this.last = { ...after, speech: [...r.speech, ...after.speech] };
    return this.last;
  }

  /**
   * Speaks into a pending recording. Yemot then reports the saved file's path; `silent`
   * plays a caller who says nothing (no file comes back).
   */
  record(silent = false): Promise<ParsedResponse> {
    const read = this.requireRead();
    if (!read.record) throw new Error(`Not recording. Last heard: ${this.heard}`);
    this.values[read.name] = silent ? 'TIMEOUT' : `${read.record.folder}/${read.record.file}.wav`;
    return this.send();
  }

  /** Lets the pending read time out without pressing anything. */
  timeout(): Promise<ParsedResponse> {
    const read = this.requireRead();
    this.values[read.name] = 'TIMEOUT';
    return this.send();
  }

  /** Playback finished: Yemot calls back with the same values. */
  continue(): Promise<ParsedResponse> {
    if (!this.last?.continues) throw new Error('Nothing is playing');
    return this.send();
  }

  /** Re-sends the last request unchanged, as a network retry would. */
  async retry(): Promise<string> {
    return this.request({});
  }

  async hangup(): Promise<void> {
    await this.request({ hangup: 'yes' });
  }

  /** The text heard in the last reply, joined for easy matching. */
  get heard(): string {
    return this.last?.speech.join(' ') ?? '';
  }

  private requireRead() {
    if (!this.last?.read) throw new Error(`Not waiting for keys. Last heard: ${this.heard}`);
    return this.last.read;
  }

  private async send(): Promise<ParsedResponse> {
    const text = await this.request({});
    this.last = parseYemotResponse(text);
    this.transcript.push(...this.last.speech);
    return this.last;
  }

  /** The raw reply text of the last request; useful to compare a retry with the original. */
  lastRaw = '';

  private async request(extra: Record<string, string>): Promise<string> {
    const q = new URLSearchParams({
      token: this.opts.token,
      ApiCallId: this.callId,
      ApiPhone: this.opts.phone ?? '',
      ApiDID: this.opts.dialled ?? '0790000000',
      ApiExtension: '1',
      ...this.values,
      ...extra,
    });
    const url = `${this.opts.baseUrl}/ivr/yemot?${q.toString()}`;
    const started = performance.now();
    for (let attempt = 0; ; attempt++) {
      let failure: Error;
      let final = false;
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
        const body = await res.text();
        if (res.ok) {
          if (!extra.hangup) this.lastRaw = body;
          this.opts.onRequest?.({ ms: performance.now() - started, ok: true, retried: attempt });
          return body;
        }
        failure = new Error(`IVR request failed: ${res.status} ${body}`);
        final = res.status < 500; // a refusal: retrying will not help
      } catch (e) {
        failure = e instanceof Error ? e : new Error(String(e));
      }
      if (final || attempt >= (this.opts.retries ?? 0)) {
        this.opts.onRequest?.({ ms: performance.now() - started, ok: false, retried: attempt });
        throw failure;
      }
      await new Promise((r) => setTimeout(r, this.opts.retryDelayMs ?? 1_000));
    }
  }
}
