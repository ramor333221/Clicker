-- Defences: a blocklist the host edits, wrong-PIN tracking for guessing limits, safe mode.

CREATE TABLE "blocked_numbers" (
    "phone_hash" TEXT NOT NULL,
    "phone_enc" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "blocked_numbers_pkey" PRIMARY KEY ("phone_hash")
);

CREATE TABLE "pin_failures" (
    "id" BIGSERIAL NOT NULL,
    "phone_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pin_failures_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "pin_failures_created_at_idx" ON "pin_failures"("created_at");
CREATE INDEX "pin_failures_phone_hash_created_at_idx" ON "pin_failures"("phone_hash", "created_at");

CREATE TABLE "system_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "safe_mode" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "system_settings_single_row" CHECK ("id" = 1)
);
INSERT INTO "system_settings" ("id") VALUES (1);
