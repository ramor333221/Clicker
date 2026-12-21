-- A question can start a new part of the quiz: the part's title and look (a divider on the projector).
ALTER TABLE "questions" ADD COLUMN "part_title" TEXT;
ALTER TABLE "questions" ADD COLUMN "part_theme" TEXT;
