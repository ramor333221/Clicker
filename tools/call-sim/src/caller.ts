import { FakePhone } from './fake-phone';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * A scripted caller: joins with the PIN, then stays on the line, answering each question with
 * `choose(transcript)` after `delayMs`, until the game ends and the call hangs up.
 */
export async function playCaller(
  phone: FakePhone,
  pin: string,
  choose: (transcript: string) => string,
  opts: { delayMs?: number; maxSteps?: number; pollMs?: number } = {},
): Promise<FakePhone> {
  let r = await phone.dialIn();
  if (r.read?.name.startsWith('pin')) r = await phone.press(pin);
  for (let step = 0; step < (opts.maxSteps ?? 2_000); step++) {
    if (r.hangup) return phone;
    if (r.continues) {
      r = await phone.continue();
    } else if (r.read?.name.startsWith('ans')) {
      await pause(opts.delayMs ?? 0);
      r = await phone.press(choose(phone.transcript.join(' ')));
    } else {
      // Waiting room (or anything else): Yemot waits a few seconds, then reports a timeout.
      await pause(opts.pollMs ?? 200);
      r = await phone.timeout();
    }
  }
  throw new Error(`Caller ${phone.callId} did not finish`);
}
