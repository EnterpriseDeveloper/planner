-- CreateEnum
CREATE TYPE "CalendarRole" AS ENUM ('admin', 'partner', 'lecturer');

-- AlterTable
ALTER TABLE "lecturers" ADD COLUMN     "location_id" UUID;

-- AlterTable
ALTER TABLE "participants" ADD COLUMN     "location_id" UUID;

-- AlterTable
ALTER TABLE "calendars" ADD COLUMN     "location_id" UUID;

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "location_id" UUID,
ADD COLUMN     "room_id" UUID;

-- AlterTable
ALTER TABLE "programs" ADD COLUMN     "location_id" UUID;

-- AlterTable
ALTER TABLE "auth_users" ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "lecturer_id" UUID,
ADD COLUMN     "location_id" UUID,
ADD COLUMN     "role" "CalendarRole" NOT NULL DEFAULT 'admin';

-- CreateTable
CREATE TABLE "locations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "is_main" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "capacity" INTEGER,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#8B5CF6',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "location_id" UUID,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rooms_location_id_idx" ON "rooms"("location_id");

-- CreateIndex
CREATE INDEX "lecturers_location_id_idx" ON "lecturers"("location_id");

-- CreateIndex
CREATE INDEX "participants_location_id_idx" ON "participants"("location_id");

-- CreateIndex
CREATE INDEX "calendars_location_id_idx" ON "calendars"("location_id");

-- CreateIndex
CREATE INDEX "events_room_id_date_idx" ON "events"("room_id", "date");

-- CreateIndex
CREATE INDEX "events_location_id_idx" ON "events"("location_id");

-- CreateIndex
CREATE INDEX "programs_location_id_idx" ON "programs"("location_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_users_lecturer_id_key" ON "auth_users"("lecturer_id");

-- CreateIndex
CREATE INDEX "auth_users_location_id_idx" ON "auth_users"("location_id");

-- AddForeignKey
ALTER TABLE "lecturers" ADD CONSTRAINT "lecturers_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "participants" ADD CONSTRAINT "participants_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calendars" ADD CONSTRAINT "calendars_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "events" ADD CONSTRAINT "events_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programs" ADD CONSTRAINT "programs_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_users" ADD CONSTRAINT "auth_users_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_users" ADD CONSTRAINT "auth_users_lecturer_id_fkey" FOREIGN KEY ("lecturer_id") REFERENCES "lecturers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "locations_one_main" ON "locations" ("is_main") WHERE "is_main";

ALTER TABLE "auth_users" ADD CONSTRAINT "auth_users_role_assignment" CHECK (
    ("role" = 'admin' AND "location_id" IS NULL AND "lecturer_id" IS NULL) OR
    ("role" = 'partner' AND "location_id" IS NOT NULL AND "lecturer_id" IS NULL) OR
    ("role" = 'lecturer' AND "location_id" IS NULL AND "lecturer_id" IS NOT NULL)
);

ALTER TABLE "events" ADD CONSTRAINT "events_room_no_overlap" EXCLUDE USING gist (
    "room_id" WITH =, "date" WITH =,
    calendar_minute_range("start_time", "end_time") WITH &&
) WHERE ("room_id" IS NOT NULL);
