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

  /** Answers the pending read with keys. */
  press(digits: string): Promise<ParsedResponse> {
    const read = this.requireRead();
    this.values[read.name] = digits;
    return this.send();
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
    const res = await fetch(`${this.opts.baseUrl}/ivr/yemot?${q.toString()}`);
    const body = await res.text();
    if (!res.ok) throw new Error(`IVR request failed: ${res.status} ${body}`);
    if (!extra.hangup) this.lastRaw = body;
    return body;
  }
}
