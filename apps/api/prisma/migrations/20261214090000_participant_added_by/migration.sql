-- Callers can be added from a host's list (name + phone) before they ever call.
ALTER TABLE "participants" ADD COLUMN "added_by_id" UUID;
ALTER TABLE "participants" ADD CONSTRAINT "participants_added_by_id_fkey"
  FOREIGN KEY ("added_by_id") REFERENCES "hosts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "participants_added_by_id_idx" ON "participants"("added_by_id");
