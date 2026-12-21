-- A trial game: a few minutes, two players, no approval. It ends by itself at this time.
ALTER TABLE "game_sessions" ADD COLUMN "trial_until" TIMESTAMPTZ(3);
