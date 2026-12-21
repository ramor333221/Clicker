import { ForbiddenException } from '@nestjs/common';
import type { GameApproval, Prisma } from '@prisma/client';

/**
 * Games callers may join now: approved by the admin (or a trial, which needs no approval), and
 * their time has not run out.
 */
export function playableWhere(now: Date): Prisma.GameSessionWhereInput {
  return {
    approval: 'APPROVED',
    AND: [
      { OR: [{ approvedUntil: null }, { approvedUntil: { gt: now } }] },
      { OR: [{ trialUntil: null }, { trialUntil: { gt: now } }] },
    ],
  };
}

/** The code of a game, sent to the dashboard only while callers may join with it. */
export function pinToShow(
  s: { pin: string; approval: GameApproval; approvedUntil: Date | null },
  now: Date,
): string | null {
  const open = s.approval === 'APPROVED' && (!s.approvedUntil || s.approvedUntil > now);
  return open ? s.pin : null;
}

/** Refuses running a game that waits for the admin, was refused, or whose approval ran out. */
export function assertPlayable(
  s: { approval: GameApproval; approvedUntil: Date | null },
  now: Date,
): void {
  if (s.approval === 'PENDING') {
    throw new ForbiddenException({
      code: 'AWAITING_APPROVAL',
      message: 'This game waits for the admin to approve it',
    });
  }
  if (s.approval === 'REJECTED') {
    throw new ForbiddenException({
      code: 'REJECTED',
      message: 'The admin did not approve this game',
    });
  }
  if (s.approvedUntil && s.approvedUntil <= now) {
    throw new ForbiddenException({
      code: 'APPROVAL_EXPIRED',
      message: 'The approval of this game has run out; ask the admin to renew it',
    });
  }
}
