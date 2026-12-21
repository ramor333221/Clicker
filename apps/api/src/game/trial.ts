import { TRIAL_KEEP_HOURS, TRIAL_PLAYERS } from '@klikerim/contracts';
import type { Prisma } from '@prisma/client';

/**
 * Trial games: a host tries a quiz without the admin's approval, for a few minutes and with two
 * players. Time is data here too: nothing runs when the minutes are over, every reader checks.
 */
type Db = Pick<Prisma.TransactionClient, '$executeRaw' | '$queryRaw' | 'sessionParticipant'>;

export function trialOver(s: { trialUntil: Date | null }, now: Date): boolean {
  return s.trialUntil !== null && s.trialUntil <= now;
}

/** Trials older than this are gone for everyone; the nightly clean-up deletes them. */
export function trialsKeptSince(now: Date): Date {
  return new Date(now.getTime() - TRIAL_KEEP_HOURS * 3_600_000);
}

/** Real games, and trials whose results are still kept. */
export function keptWhere(now: Date): Prisma.GameSessionWhereInput {
  return { OR: [{ trialUntil: null }, { trialUntil: { gt: trialsKeptSince(now) } }] };
}

/** Writes down that trials whose minutes are over have ended; their PINs are free again. */
export async function endOverdueTrials(db: Db, now: Date): Promise<void> {
  await db.$executeRaw`
    UPDATE game_sessions
    SET status = 'ENDED', ended_at = trial_until, paused_at = NULL, paused_from = NULL,
        part_screen = NULL, part_screen_until = NULL, version = version + 1
    WHERE trial_until <= ${now} AND status <> 'ENDED'`;
}

/**
 * Whether a trial has no room for this participant (null: someone new). Locks the game's row, so
 * two callers at the same moment cannot both take the last place: call it in the transaction that
 * adds the player.
 */
export async function trialFull(
  db: Db,
  s: { id: string; trialUntil: Date | null },
  participantId: string | null,
): Promise<boolean> {
  if (!s.trialUntil) return false;
  await db.$queryRaw`SELECT id FROM game_sessions WHERE id = ${s.id}::uuid FOR UPDATE`;
  const players = await db.sessionParticipant.findMany({
    where: { sessionId: s.id },
    select: { participantId: true },
  });
  return players.length >= TRIAL_PLAYERS && !players.some((p) => p.participantId === participantId);
}
