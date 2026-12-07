ALTER TABLE "lecturers" ADD COLUMN "availabilities" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "participants" ADD COLUMN "availabilities" JSONB NOT NULL DEFAULT '[]';
