-- What the projector shows over the game: nothing extra, the top 10, or everyone.
CREATE TYPE "ScreenBoard" AS ENUM ('NONE', 'TOP10', 'ALL');
ALTER TABLE "game_sessions" ADD COLUMN "screen_board" "ScreenBoard" NOT NULL DEFAULT 'NONE';
