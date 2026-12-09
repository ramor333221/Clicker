-- A caller deleted on request keeps their answers (so game results stay correct) but loses
-- every personal detail.
ALTER TABLE "participants" ADD COLUMN "forgotten_at" TIMESTAMPTZ(3);
