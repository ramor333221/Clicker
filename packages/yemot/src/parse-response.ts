/**
 * Reads a reply we sent to Yemot back into a structure. Used by the call simulator and by
 * tests: it plays the part of the Yemot system.
 */
export interface ParsedRead {
  name: string;
  max: number;
  min: number;
  timeoutSec: number;
  allowed: string | null;
  /** Set when the read records the caller's voice instead of reading keys. */
  record: { folder: string; file: string; maxSec: number } | null;
}

export interface ParsedResponse {
  /** Spoken segments in order; numbers as digits. */
  speech: string[];
  read: ParsedRead | null;
  hangup: boolean;
  /** Only played messages: Yemot calls the API again after playback. */
  continues: boolean;
}

function parseMessages(m: string): string[] {
  if (!m) return [];
  return m.split('.').map((seg) => seg.replace(/^[a-z]-/, ''));
}

export function parseYemotResponse(text: string): ParsedResponse {
  const out: ParsedResponse = { speech: [], read: null, hangup: false, continues: false };
  if (!text) return out;
  for (const cmd of text.split('&')) {
    const eq = cmd.indexOf('=');
    const key = cmd.slice(0, eq);
    const value = cmd.slice(eq + 1);
    if (key === 'id_list_message') {
      out.speech.push(...parseMessages(value));
    } else if (key === 'go_to_folder' && value === 'hangup') {
      out.hangup = true;
    } else if (key === 'read') {
      const last = value.lastIndexOf('=');
      out.speech.push(...parseMessages(value.slice(0, last)));
      const s = value.slice(last + 1).split(',');
      if (s[2] === 'record') {
        out.read = {
          name: s[0] ?? '',
          max: 0,
          min: 0,
          timeoutSec: Number(s[9]),
          allowed: null,
          record: { folder: s[3] ?? '', file: s[4] ?? '', maxSec: Number(s[9]) },
        };
        continue;
      }
      out.read = {
        name: s[0] ?? '',
        max: Number(s[2]),
        min: Number(s[3]),
        timeoutSec: Number(s[4]),
        allowed: s[9] ? s[9].split('.').join('') : null,
        record: null,
      };
    } else {
      throw new Error(`Unknown Yemot command: ${key}`);
    }
  }
  out.continues = !out.read && !out.hangup;
  return out;
}
