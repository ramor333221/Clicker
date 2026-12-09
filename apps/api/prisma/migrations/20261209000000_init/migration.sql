-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "QuizMode" AS ENUM ('QUIZ', 'POLL');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('LOBBY', 'QUESTION_OPEN', 'QUESTION_CLOSED', 'PAUSED', 'ENDED');

-- CreateEnum
CREATE TYPE "CallStep" AS ENUM ('RECORD_NAME', 'ENTER_PIN', 'WAITING', 'HEARING_QUESTION', 'AWAITING_ANSWER', 'FINISHED');

-- CreateTable
CREATE TABLE "hosts" (
    "id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hosts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quizzes" (
    "id" UUID NOT NULL,
    "host_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "mode" "QuizMode" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "quizzes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "correct_option" SMALLINT,
    "time_limit_sec" SMALLINT NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "game_sessions" (
    "id" UUID NOT NULL,
    "quiz_id" UUID NOT NULL,
    "pin" CHAR(6) NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'LOBBY',
    "current_question_id" UUID,
    "question_opened_at" TIMESTAMPTZ(3),
    "question_close_at" TIMESTAMPTZ(3),
    "paused_at" TIMESTAMPTZ(3),
    "paused_from" "SessionStatus",
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(3),

    CONSTRAINT "game_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participants" (
    "id" UUID NOT NULL,
    "phone_hash" TEXT,
    "phone_enc" TEXT,
    "display_name" TEXT,
    "name_audio_path" TEXT,
    "is_guest" BOOLEAN NOT NULL DEFAULT false,
    "registered_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_participants" (
    "session_id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "total_answer_ms" INTEGER NOT NULL DEFAULT 0,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_participants_pkey" PRIMARY KEY ("session_id","participant_id")
);

-- CreateTable
CREATE TABLE "answers" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "participant_id" UUID NOT NULL,
    "option" SMALLINT NOT NULL,
    "answered_at" TIMESTAMPTZ(3) NOT NULL,
    "answer_ms" INTEGER NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "voided" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "answers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "call_states" (
    "api_call_id" TEXT NOT NULL,
    "participant_id" UUID,
    "session_id" UUID,
    "step" "CallStep" NOT NULL,
    "question_id" UUID,
    "question_heard_at" TIMESTAMPTZ(3),
    "pin_attempts" SMALLINT NOT NULL DEFAULT 0,
    "ended_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "call_states_pkey" PRIMARY KEY ("api_call_id")
);

-- CreateTable
CREATE TABLE "domain_events" (
    "id" BIGSERIAL NOT NULL,
    "session_id" UUID,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "domain_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "hosts_email_key" ON "hosts"("email");

-- CreateIndex
CREATE INDEX "quizzes_host_id_idx" ON "quizzes"("host_id");

-- CreateIndex
CREATE UNIQUE INDEX "questions_quiz_id_position_key" ON "questions"("quiz_id", "position");

-- CreateIndex
CREATE INDEX "game_sessions_pin_idx" ON "game_sessions"("pin");

-- CreateIndex
CREATE UNIQUE INDEX "participants_phone_hash_key" ON "participants"("phone_hash");

-- CreateIndex
CREATE INDEX "session_participants_session_id_score_idx" ON "session_participants"("session_id", "score" DESC);

-- CreateIndex
CREATE INDEX "answers_session_id_question_id_idx" ON "answers"("session_id", "question_id");

-- CreateIndex
CREATE UNIQUE INDEX "answers_session_id_question_id_participant_id_key" ON "answers"("session_id", "question_id", "participant_id");

-- CreateIndex
CREATE INDEX "call_states_session_id_idx" ON "call_states"("session_id");

-- CreateIndex
CREATE INDEX "domain_events_session_id_id_idx" ON "domain_events"("session_id", "id");

-- AddForeignKey
ALTER TABLE "quizzes" ADD CONSTRAINT "quizzes_host_id_fkey" FOREIGN KEY ("host_id") REFERENCES "hosts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_quiz_id_fkey" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_participants" ADD CONSTRAINT "session_participants_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_participants" ADD CONSTRAINT "session_participants_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answers" ADD CONSTRAINT "answers_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answers" ADD CONSTRAINT "answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "answers" ADD CONSTRAINT "answers_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_states" ADD CONSTRAINT "call_states_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "call_states" ADD CONSTRAINT "call_states_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "domain_events" ADD CONSTRAINT "domain_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "game_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- A PIN is unique only while its game is active, so PINs can be reused after a game ends.
CREATE UNIQUE INDEX "game_sessions_active_pin_key" ON "game_sessions"("pin") WHERE "status" <> 'ENDED';

-- A PIN is always exactly six digits.
ALTER TABLE "game_sessions" ADD CONSTRAINT "game_sessions_pin_format" CHECK ("pin" ~ '^[0-9]{6}$');

-- Answer keys and option counts stay in range.
ALTER TABLE "answers" ADD CONSTRAINT "answers_option_range" CHECK ("option" BETWEEN 1 AND 4);
ALTER TABLE "questions" ADD CONSTRAINT "questions_correct_option_range" CHECK ("correct_option" IS NULL OR "correct_option" BETWEEN 1 AND 4);
ALTER TABLE "questions" ADD CONSTRAINT "questions_time_limit_range" CHECK ("time_limit_sec" BETWEEN 5 AND 60);

-- The audit log is append-only: rows are never changed. (Deleting a whole game removes its events by cascade.)
CREATE FUNCTION domain_events_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'domain_events rows cannot be updated';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER domain_events_no_update
  BEFORE UPDATE ON "domain_events"
  FOR EACH ROW EXECUTE FUNCTION domain_events_append_only();
