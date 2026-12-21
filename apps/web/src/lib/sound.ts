'use client';

/**
 * Sounds for the game, made in the browser with the Web Audio API: no audio files, nothing to
 * license. Browsers only allow sound after a click, so the control page asks for one click first.
 * When the game is over the tune stops and, after the winners' fanfare, the audio engine is shut.
 */

type Wave = OscillatorType;

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = typeof window !== 'undefined' && localStorage.getItem('klk-muted') === '1';
let musicOn = typeof window !== 'undefined' && localStorage.getItem('klk-music') !== '0';
let musicTimer: ReturnType<typeof setTimeout> | null = null;
/** True once the game is over (or the control page is closed): no tune, and soon no sound at all. */
let held = false;
let shutTimer: ReturnType<typeof setTimeout> | null = null;
/** Calm between questions; quicker and tenser while a question is open. */
let mood: 'calm' | 'tense' = 'calm';

/** How long the fanfare needs before the audio engine is shut at the end. */
const SHUT_AFTER_MS = 7_000;

/**
 * Overall loudness. Everything goes through a limiter and then a boost, so the room hears it
 * clearly without the loud moments (the fanfare) crackling.
 */
const VOLUME = 1;
const BOOST = 2.2;

export function audioReady(): boolean {
  return ctx !== null && ctx.state === 'running';
}

/** Call from a click: creates and starts the audio engine. */
export async function enableAudio(): Promise<void> {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : VOLUME;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    const boost = ctx.createGain();
    boost.gain.value = BOOST;
    master.connect(limiter).connect(boost).connect(ctx.destination);
  }
  await ctx.resume();
  if (musicOn) startMusic();
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  localStorage.setItem('klk-muted', m ? '1' : '0');
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : VOLUME, ctx.currentTime, 0.05);
}

export function isMusicOn(): boolean {
  return musicOn;
}

export function setMusic(on: boolean): void {
  musicOn = on;
  localStorage.setItem('klk-music', on ? '1' : '0');
  if (on) startMusic();
  else stopMusic();
}

/**
 * The game is over (or the page is closing): stop the tune at once, let the last effects (the
 * winners' fanfare) finish, then shut the audio engine so nothing more is heard. `false` brings
 * it back, for the next game. The host's music setting is not changed.
 */
export function holdAudio(h: boolean): void {
  held = h;
  if (shutTimer) clearTimeout(shutTimer);
  shutTimer = null;
  if (h) {
    stopMusic();
    shutTimer = setTimeout(() => {
      shutTimer = null;
      if (held && ctx && ctx.state === 'running') void ctx.suspend();
    }, SHUT_AFTER_MS);
  } else if (ctx) {
    void ctx.resume().then(() => {
      if (musicOn && !held) startMusic();
    });
  }
}

export function setMood(m: 'calm' | 'tense'): void {
  mood = m;
}

// ---------------------------------------------------------------------------------------------

function note(freq: number, at: number, dur: number, vol = 0.25, wave: Wave = 'sine'): void {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = wave;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** A pitch that slides, for booms and thumps. */
function slide(from: number, to: number, at: number, dur: number, vol = 0.25, wave: Wave = 'sine') {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = wave;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(to, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + dur + 0.05);
}

/** A burst of filtered noise: hats, snares, cymbals and whooshes. */
function noise(
  at: number,
  dur: number,
  vol: number,
  filter: { type: BiquadFilterType; from: number; to?: number },
): void {
  if (!ctx || !master) return;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = filter.type;
  f.frequency.setValueAtTime(filter.from, at);
  if (filter.to) f.frequency.exponentialRampToValueAtTime(filter.to, at + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + Math.min(0.02, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(master);
  src.start(at, Math.random() * 0.4);
  src.stop(at + dur + 0.05);
}

function now(delay = 0): number {
  return (ctx?.currentTime ?? 0) + 0.02 + delay;
}

function seq(notes: [number, number, number?, Wave?][], step = 0.11, delay = 0): void {
  if (!ctx) return;
  const t = now(delay);
  notes.forEach(([f, d, v, w], i) => note(f, t + i * step, d, v ?? 0.25, w ?? 'triangle'));
}

const N = {
  C4: 261.63,
  G4: 392,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  C6: 1046.5,
  E6: 1318.5,
  G6: 1568,
};
const PENTA = [N.C5, N.D5, N.E5, N.G5, N.A5, N.C6];

/** A drum roll that speeds up, `dur` seconds long. */
function drumroll(dur: number, delay = 0): void {
  const t0 = now(delay);
  let t = 0;
  let gap = 0.09;
  while (t < dur) {
    noise(t0 + t, 0.07, 0.12 + (0.18 * t) / dur, { type: 'bandpass', from: 1800 });
    t += gap;
    gap = Math.max(0.035, gap * 0.96);
  }
}

function cymbal(delay = 0): void {
  noise(now(delay), 1.6, 0.22, { type: 'highpass', from: 6000 });
  slide(110, 45, now(delay), 0.5, 0.35);
}

export const sfx = {
  /** Someone joined: a soft pop. */
  join: () =>
    seq(
      [
        [N.G5, 0.12, 0.18],
        [N.C6, 0.16, 0.18],
      ],
      0.06,
    ),
  /** A new question: a whoosh up into a boom, then a rising chime. */
  question: () => {
    noise(now(), 0.7, 0.18, { type: 'bandpass', from: 300, to: 5000 });
    slide(180, 50, now(0.65), 0.45, 0.4);
    seq(
      [
        [N.C5, 0.18],
        [N.E5, 0.18],
        [N.G5, 0.18],
        [N.C6, 0.4],
      ],
      0.09,
      0.75,
    );
  },
  /** An answer came in: a tiny pluck on a random happy note. */
  answer: () =>
    note(PENTA[Math.floor(Math.random() * PENTA.length)]! * 2, now(), 0.12, 0.08, 'triangle'),
  /** The last seconds: a tick, sharper in the last three. */
  tick: (sec: number) =>
    sec <= 3 ? seq([[2000, 0.07, 0.16, 'square']]) : seq([[1500, 0.05, 0.11, 'square']]),
  /** Time is up: a low two-note bell. */
  timeUp: () =>
    seq(
      [
        [N.G4, 0.5, 0.3, 'sine'],
        [N.C4, 0.7, 0.3, 'sine'],
      ],
      0.18,
    ),
  /** The results and the right answer appear. */
  reveal: (delay = 0) => {
    seq(
      [
        [N.E5, 0.15],
        [N.G5, 0.15],
        [N.C6, 0.15],
        [N.E6, 0.5],
      ],
      0.08,
      delay,
    );
    noise(now(delay + 0.24), 0.5, 0.06, { type: 'highpass', from: 7000 });
  },
  /** The standings come up on the screen: a sparkle running up. */
  board: () =>
    seq(
      [N.C5, N.E5, N.G5, N.B5, N.C6, N.E6, N.G6].map(
        (f) => [f, 0.25, 0.12] as [number, number, number],
      ),
      0.05,
    ),
  /** The winners: a drum roll, a crash, then a festive fanfare. */
  winners: () => {
    drumroll(1.8);
    cymbal(1.85);
    seq(
      [
        [N.C5, 0.2],
        [N.C5, 0.12],
        [N.E5, 0.2],
        [N.G5, 0.2],
        [N.E5, 0.12],
        [N.G5, 0.25],
        [N.C6, 0.9, 0.3],
      ],
      0.14,
      1.9,
    );
    seq(
      [
        [N.C4, 1.4, 0.12, 'sine'],
        [N.G4, 1.4, 0.1, 'sine'],
      ],
      0,
      2.7,
    );
  },
};

// ---------------------------------------------------------------------------------------------

/**
 * The background tune: an arpeggio on a pentatonic scale with a soft pad, generated on the fly so
 * it never repeats exactly. While a question is open it plays faster, with a light beat.
 */
const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
const CHORDS = [
  [0, 2, 4],
  [4, 6, 1],
  [5, 2, 4],
  [3, 5, 0],
];

function startMusic(): void {
  if (!ctx || musicTimer || held) return;
  let bar = 0;
  const playBar = () => {
    if (!ctx || !musicOn || held) {
      musicTimer = null;
      return;
    }
    const tense = mood === 'tense';
    const step = tense ? 0.3 : 0.45;
    const len = step * 8;
    const t = ctx.currentTime + 0.05;
    const chord = CHORDS[bar % CHORDS.length]!;
    // Pad: the chord's root, long and quiet.
    note(SCALE[chord[0]!]! / 2, t, len, 0.05, 'sine');
    for (let i = 0; i < 8; i++) {
      const idx = chord[i % 3]! + (i >= 4 ? 2 : 0);
      const f = SCALE[idx % SCALE.length]! * (idx >= SCALE.length ? 2 : 1);
      note(f, t + i * step, step * 1.3, tense ? 0.05 : 0.045, 'triangle');
      if (tense) {
        // A light beat: a soft hat every step, a low thump on the first and fifth.
        noise(t + i * step, 0.05, 0.035, { type: 'highpass', from: 8000 });
        if (i % 4 === 0) slide(120, 50, t + i * step, 0.2, 0.12);
      }
    }
    bar++;
    musicTimer = setTimeout(playBar, len * 1000);
  };
  playBar();
}

function stopMusic(): void {
  if (musicTimer) clearTimeout(musicTimer);
  musicTimer = null;
}
