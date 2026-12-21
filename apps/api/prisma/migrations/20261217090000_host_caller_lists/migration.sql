-- Each host has their own list of callers; one number can be on many lists.
CREATE TABLE "host_callers" (
    "host_id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "display_name" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "host_callers_pkey" PRIMARY KEY ("host_id","participant_id")
);

CREATE INDEX "host_callers_participant_id_idx" ON "host_callers"("participant_id");

ALTER TABLE "host_callers" ADD CONSTRAINT "host_callers_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "host_callers" ADD CONSTRAINT "host_callers_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The lists so far: whoever added a caller has them on their list, with the name they gave.
INSERT INTO "host_callers" ("host_id", "participant_id", "display_name", "created_at")
SELECT "added_by_id", "id", "display_name", "created_at" FROM "participants"
WHERE "added_by_id" IS NOT NULL AND "forgotten_at" IS NULL;
