#!/usr/bin/env node
/**
 * Makes the two short phone tones and uploads them to the Yemot system, where the API plays them
 * when YEMOT_TONES=on:
 *   klikerim_sounds/question.wav  a rising two-note chime before each question
 *   klikerim_sounds/saved.wav     a bright two-note chime when an answer is saved
 *
 *   node infra/yemot/upload-tones.mjs            (reads YEMOT_SYSTEM / YEMOT_PASSWORD from .env.vercel)
 *   node infra/yemot/upload-tones.mjs --dry-run  (only writes the .wav files to backups/tones)
 * The tones are generated here (pure sine notes), so there is nothing to license.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const API = 'https://www.call2all.co.il/ym/api';
const RATE = 8000; // telephone quality: 8 kHz, 16-bit, mono

/** Notes as [frequency Hz, seconds]; each fades in and out so it does not click. */
function wav(notes, volume = 0.5) {
  const samples = [];
  for (const [freq, sec] of notes) {
    const n = Math.round(sec * RATE);
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      const env = Math.min(1, i / (RATE * 0.01)) * Math.min(1, (n - i) / (RATE * 0.04));
      const v = Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(4 * Math.PI * freq * t) * 0.2;
      samples.push(Math.round(v * env * volume * 32767));
    }
  }
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(v, i * 2));
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

const TONES = {
  question: wav([
    [523.25, 0.13], // C5
    [659.25, 0.13], // E5
    [783.99, 0.22], // G5
  ]),
  saved: wav([
    [880, 0.09], // A5
    [1318.5, 0.18], // E6
  ]),
};

function readEnv(file) {
  const out = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim());
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const dir = resolve(root, 'backups/tones');
mkdirSync(dir, { recursive: true });
for (const [name, buf] of Object.entries(TONES)) writeFileSync(resolve(dir, `${name}.wav`), buf);
console.log(`Tone files written to ${dir}`);
if (process.argv.includes('--dry-run')) process.exit(0);

const env = { ...readEnv(resolve(root, '.env.vercel')), ...process.env };
if (!env.YEMOT_SYSTEM || !env.YEMOT_PASSWORD) {
  console.error('Set YEMOT_SYSTEM and YEMOT_PASSWORD (in .env.vercel)');
  process.exit(1);
}
const token = `${env.YEMOT_SYSTEM}:${env.YEMOT_PASSWORD}`;

for (const [name, buf] of Object.entries(TONES)) {
  const form = new FormData();
  form.set('token', token);
  form.set('path', `ivr2:/klikerim_sounds/${name}.wav`);
  form.set('convertAudio', '0');
  form.set('file', new Blob([buf], { type: 'audio/wav' }), `${name}.wav`);
  const res = await fetch(`${API}/UploadFile`, { method: 'POST', body: form });
  const body = await res.json().catch(() => ({}));
  if (body.responseStatus !== 'OK') {
    console.error(`Upload of ${name}.wav failed:`, body.message ?? res.status);
    process.exit(1);
  }
  console.log(`Uploaded klikerim_sounds/${name}.wav`);
}

const list = await fetch(`${API}/GetIVR2Dir`, {
  method: 'POST',
  body: new URLSearchParams({ token, path: 'ivr2:/klikerim_sounds' }),
}).then((r) => r.json());
const names = (list.files ?? []).map((f) => f.name).join(', ');
console.log(`On the Yemot system now: ${names || '(nothing listed)'}`);
console.log('Turn the tones on with YEMOT_TONES=on (deploy.mjs sets it when .env.vercel has it).');
