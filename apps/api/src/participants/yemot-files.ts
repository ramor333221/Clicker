import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

/** Recordings are a few seconds long; anything bigger is not one of ours. */
const MAX_BYTES = 2 * 1024 * 1024;
const TIMEOUT_MS = 10_000;

export class RecordingNotFound extends Error {}

/**
 * Reads and deletes callers' name recordings on the Yemot system through Yemot's web API.
 *
 * Calls used (check against Yemot's current API documentation before going live):
 *   GET <api>/DownloadFile?token=<system>:<password>&path=ivr2:/<folder>/<file>.wav
 *   GET <api>/FileAction?token=<system>:<password>&action=delete&what=ivr2:/<folder>/<file>.wav
 * An error comes back as JSON with responseStatus other than OK. The token carries the
 * password, so request URLs are never logged.
 */
@Injectable()
export class YemotFiles {
  private readonly log = new Logger(YemotFiles.name);

  constructor(@Inject(ENV) private readonly env: Env) {}

  get configured(): boolean {
    return Boolean(this.env.YEMOT_SYSTEM && this.env.YEMOT_PASSWORD);
  }

  /** The recording's audio (WAV). Throws RecordingNotFound if Yemot does not have it. */
  async download(path: string): Promise<Buffer> {
    const res = await this.call('DownloadFile', { path: `ivr2:/${path}` });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('json') || type.includes('text/html')) {
      throw new RecordingNotFound(`Yemot has no recording at ${path}`);
    }
    const length = Number(res.headers.get('content-length') ?? 0);
    if (length > MAX_BYTES) throw new RecordingNotFound('Recording too large');
    const body = Buffer.from(await res.arrayBuffer());
    if (body.length > MAX_BYTES) throw new RecordingNotFound('Recording too large');
    return body;
  }

  /** Best effort: a recording that cannot be deleted now is logged, never fatal. */
  async remove(path: string): Promise<void> {
    if (!this.configured) return;
    try {
      const res = await this.call('FileAction', { action: 'delete', what: `ivr2:/${path}` });
      const body = (await res.json().catch(() => ({}))) as { responseStatus?: string };
      if (!res.ok || body.responseStatus !== 'OK') {
        this.log.warn(`Yemot did not delete a recording (status ${res.status})`);
      }
    } catch (e) {
      this.log.warn(`Could not reach Yemot to delete a recording: ${(e as Error).message}`);
    }
  }

  private async call(method: string, params: Record<string, string>): Promise<Response> {
    if (!this.configured) {
      throw new ServiceUnavailableException(
        'Recorded names cannot be played: set YEMOT_SYSTEM and YEMOT_PASSWORD',
      );
    }
    const url = new URL(`${this.env.YEMOT_API_URL.replace(/\/+$/, '')}/${method}`);
    url.searchParams.set('token', `${this.env.YEMOT_SYSTEM}:${this.env.YEMOT_PASSWORD}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    try {
      return await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      // Never include the URL: it holds the password.
      throw new ServiceUnavailableException('Yemot is not answering; try again shortly');
    }
  }
}
