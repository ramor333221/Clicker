-- Unique input names per step and exact-retry replies for the IVR webhook.
ALTER TABLE "call_states" ADD COLUMN "seq" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "call_states" ADD COLUMN "pending_input" TEXT;
ALTER TABLE "call_states" ADD COLUMN "last_request_hash" TEXT;
ALTER TABLE "call_states" ADD COLUMN "last_response" TEXT;

-- Finds the earliest moment a caller heard a question, across all their calls.
CREATE INDEX "call_states_participant_question_idx" ON "call_states"("participant_id", "question_id");
