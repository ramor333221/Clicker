import { z } from 'zod';

const base64Key = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be a base64-encoded 32-byte key');

/** An empty value in .env means "not set". */
const optional = <T extends z.ZodTypeAny>(t: T) =>
  z.preprocess((v) => (v === '' ? undefined : v), t.optional());

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  /** `server`: a long-running process. `serverless`: Vercel functions (no sockets, polling). */
  RUNTIME: z.enum(['server', 'serverless']).default('server'),
  PORT: z.coerce.number().int().positive().default(3001),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DATABASE_URL: z.string().url(),
  YEMOT_TOKEN: z.string().min(16, 'YEMOT_TOKEN must be at least 16 characters'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  PHONE_HASH_KEY: base64Key,
  PHONE_ENC_KEY: base64Key,
  /** Vercel sends it with the daily clean-up of old games; without it the clean-up is refused. */
  CRON_SECRET: optional(z.string().min(16)),
  WEB_ORIGIN: z.string().url().default('http://localhost:3000'),
  /** The number callers dial, shown on the projector (read by the dashboard at runtime). */
  DIAL_NUMBER: optional(z.string().max(30)),
  /**
   * Short tones on the phone (question starts, answer saved). `on` needs the tone files on the
   * Yemot system: `node infra/yemot/upload-tones.mjs` puts them there.
   */
  YEMOT_TONES: z.enum(['on', 'off']).default('off'),
  /** A repeat of the previous request within this time after a playback reply counts as a retry. */
  IVR_RETRY_WINDOW_MS: z.coerce.number().int().min(0).max(10_000).default(1_500),
  /** Yemot's web API, used to play and delete callers' recorded names. */
  YEMOT_API_URL: z.string().url().default('https://www.call2all.co.il/ym/api'),
  /** Yemot system number and password. Optional: without them, recorded names cannot be played. */
  YEMOT_SYSTEM: optional(z.string().regex(/^\d+$/, 'digits only')),
  YEMOT_PASSWORD: optional(z.string()),
  /**
   * "Log in with Google": the Web client from Google Cloud. Without both, the button is hidden.
   * Its redirect URI is WEB_ORIGIN + /api/auth/google/callback.
   */
  GOOGLE_CLIENT_ID: optional(z.string()),
  GOOGLE_CLIENT_SECRET: optional(z.string()),
  // --- Email to the admin when someone signs up or asks to open a game (Resend, optional) ---
  /** Without it no email is sent; the dashboard still shows what waits for approval. */
  RESEND_API_KEY: optional(z.string()),
  ADMIN_NOTIFY_EMAIL: optional(z.string().email()),
  MAIL_FROM: z.string().default('Klikerim <onboarding@resend.dev>'),
  // --- Defences on the phone line (see docs/security.md) ---
  /** New calls one number may make in 10 minutes; more are refused with a short message. */
  CALLS_PER_NUMBER_10MIN: z.coerce.number().int().min(1).default(20),
  /** Wrong PINs one number may enter in an hour; after that it may not enter a PIN. */
  PIN_FAILS_PER_NUMBER_HOUR: z.coerce.number().int().min(1).default(10),
  /** Wrong PINs system-wide in one minute; above it, one wrong PIN ends the call. */
  PIN_FAILS_SYSTEM_MINUTE: z.coerce.number().int().min(1).default(60),
  /** Requests one call may make in 10 seconds (a real call makes a few). */
  IVR_REQUESTS_PER_CALL_10S: z.coerce.number().int().min(1).default(40),
  /** Optional: only these addresses (IPs or CIDR ranges, comma-separated) may call /ivr. */
  YEMOT_ALLOWED_IPS: optional(z.string()),
  /** Folder on the Yemot system where callers' recorded names are saved. */
  YEMOT_NAMES_FOLDER: z
    .string()
    .regex(/^[A-Za-z0-9_/-]+$/, 'letters, digits, _ - / only')
    .default('klikerim_names'),
});

export type Env = z.infer<typeof EnvSchema>;
export type Runtime = Env['RUNTIME'];

/** Parses process.env once at start-up and fails fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return parsed.data;
}
