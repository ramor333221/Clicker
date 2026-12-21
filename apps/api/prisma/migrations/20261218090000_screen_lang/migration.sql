-- The projector's language per game: "he" or "en".
ALTER TABLE "game_sessions" ADD COLUMN "screen_lang" TEXT NOT NULL DEFAULT 'he';
