-- Hosts may log in with Google: such an account has no password.
ALTER TABLE "hosts" ADD COLUMN "google_id" TEXT;
ALTER TABLE "hosts" ALTER COLUMN "password_hash" DROP NOT NULL;
CREATE UNIQUE INDEX "hosts_google_id_key" ON "hosts"("google_id");
