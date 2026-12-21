-- The host can set the question order for one game without changing the quiz.
ALTER TABLE "game_sessions" ADD COLUMN "question_order" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[];
