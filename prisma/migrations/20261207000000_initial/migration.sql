-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "lecturers" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#6366F1',
    "unavailabilities" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lecturers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "participants" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT '#EC4899',
    "unavailabilities" JSONB NOT NULL DEFAULT '[]',
    "program_start" TEXT,
    "program_end" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calendars" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#4F46E5',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "participant_id" UUID,

    CONSTRAINT "calendars_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "events" (
    "id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "start_time" VARCHAR(5) NOT NULL,
    "end_time" VARCHAR(5) NOT NULL,
    "notes" TEXT,
    "topic" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lecturer_id" UUID,
    "participant_id" UUID,
    "calendar_id" UUID,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programs" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "raw_content" TEXT,
    "topics" JSONB NOT NULL DEFAULT '[]',
    "total_ue" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "programs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calendars_participant_id_idx" ON "calendars"("participant_id");

-- CreateIndex
CREATE INDEX "events_date_start_time_idx" ON "events"("date", "start_time");

-- CreateIndex
CREATE INDEX "events_lecturer_id_date_idx" ON "events"("lecturer_id", "date");

-- CreateIndex
CREATE INDEX "events_participant_id_date_idx" ON "events"("participant_id", "date");

-- CreateIndex
CREATE INDEX "events_calendar_id_date_idx" ON "events"("calendar_id", "date");

-- AddForeignKey
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_participant_id_fkey" FOREIGN KEY ("participant_id") REFERENCES "participants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_calendar_id_fkey" FOREIGN KEY ("calendar_id") REFERENCES "calendars"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- GiST uses btree_gist for equality on UUID and date strings.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "events"
    ADD CONSTRAINT "events_valid_hours" CHECK (
        "start_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "end_time" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        AND "end_time" > "start_time"
    );

-- Store wall-clock times for compatibility with the current API.
-- A half-open minute range lets one appointment start when another ends.
CREATE FUNCTION calendar_minute_range(start_time text, end_time text)
RETURNS int4range LANGUAGE SQL IMMUTABLE STRICT AS $$
    SELECT int4range(
        (substring(start_time, 1, 2)::integer * 60) + substring(start_time, 4, 2)::integer,
        (substring(end_time, 1, 2)::integer * 60) + substring(end_time, 4, 2)::integer,
        '[)'
    );
$$;

ALTER TABLE "events"
    ADD CONSTRAINT "events_lecturer_no_overlap" EXCLUDE USING gist (
        "lecturer_id" WITH =, "date" WITH =,
        calendar_minute_range("start_time", "end_time") WITH &&
    ) WHERE ("lecturer_id" IS NOT NULL),
    ADD CONSTRAINT "events_participant_no_overlap" EXCLUDE USING gist (
        "participant_id" WITH =, "date" WITH =,
        calendar_minute_range("start_time", "end_time") WITH &&
    ) WHERE ("participant_id" IS NOT NULL);
