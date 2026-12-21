-- Anyone may open an account; only opening a game still needs the admin.
ALTER TABLE "hosts" ADD COLUMN "sessions_valid_from" TIMESTAMPTZ(3);
UPDATE "hosts" SET "status" = 'ACTIVE' WHERE "status" = 'PENDING';
