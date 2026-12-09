-- The host reveals the correct answer separately from closing the question.
ALTER TABLE "game_sessions" ADD COLUMN "answer_revealed" BOOLEAN NOT NULL DEFAULT false;
