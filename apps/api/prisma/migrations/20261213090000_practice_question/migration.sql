-- A quiz's first question may be a practice round: callers hear if they were right, but it scores nothing.
ALTER TABLE "questions" ADD COLUMN "practice" BOOLEAN NOT NULL DEFAULT false;
