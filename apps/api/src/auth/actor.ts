import type { HostSession } from './session.service';

/** The logged-in host, as checked against the database on this request. */
export interface Actor extends HostSession {
  name: string | null;
  /** The admin approves accounts and games and may see and change everything. */
  isAdmin: boolean;
}

/** A Prisma filter for rows the actor may touch: the admin's covers every host's rows. */
export function ownedBy(actor: Actor): { hostId?: string } {
  return actor.isAdmin ? {} : { hostId: actor.hostId };
}

/** How long one approval of a game lasts. */
export const GAME_APPROVAL_DAYS = 30;
export const GAME_APPROVAL_MS = GAME_APPROVAL_DAYS * 24 * 60 * 60 * 1000;
