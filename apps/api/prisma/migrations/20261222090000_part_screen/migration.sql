-- The host can put a part's divider on the projector, for a set time or until hidden.
ALTER TABLE "game_sessions" ADD COLUMN "part_screen" SMALLINT;
ALTER TABLE "game_sessions" ADD COLUMN "part_screen_until" TIMESTAMPTZ(3);
