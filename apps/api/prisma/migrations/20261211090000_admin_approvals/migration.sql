-- Admin role, account approval and game-opening approval.
CREATE TYPE "HostRole" AS ENUM ('ADMIN', 'HOST');
CREATE TYPE "HostStatus" AS ENUM ('PENDING', 'ACTIVE', 'BLOCKED');
CREATE TYPE "GameApproval" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- Existing accounts stay active; existing games stay playable without a time limit.
ALTER TABLE "hosts"
  ADD COLUMN "name" TEXT,
  ADD COLUMN "role" "HostRole" NOT NULL DEFAULT 'HOST',
  ADD COLUMN "status" "HostStatus" NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "game_sessions"
  ADD COLUMN "approval" "GameApproval" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "approved_until" TIMESTAMPTZ(3);

CREATE INDEX "game_sessions_approval_idx" ON "game_sessions"("approval");
