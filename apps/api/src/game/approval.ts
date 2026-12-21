import { ForbiddenException } from '@nestjs/common';
import type { GameApproval, Prisma } from '@prisma/client';

/** Games callers may join now: approved by the admin, and the approval has not run out. */
export function playableWhere(now: Date): Prisma.GameSessionWhereInput {
  return {
    approval: 'APPROVED',
    OR: [{ approvedUntil: null }, { approvedUntil: { gt: now } }],
  };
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
