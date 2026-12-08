ALTER TABLE "auth_users" ADD COLUMN "session_revision" INTEGER NOT NULL DEFAULT 0;

-- Lock the referenced row against a concurrent legacy location assignment while
-- verifying that each link stays inside the same location, including NULL.
CREATE FUNCTION calendar_assert_link_location(
    relation regclass, related_id uuid, expected_location uuid
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    linked_location uuid;
BEGIN
    IF related_id IS NULL THEN
        RETURN;
    END IF;
    EXECUTE format('SELECT "location_id" FROM %s WHERE "id" = $1 FOR SHARE', relation)
        INTO linked_location USING related_id;
    IF linked_location IS DISTINCT FROM expected_location THEN
        RAISE check_violation USING
            MESSAGE = 'Linked calendar records must belong to the same location',
            CONSTRAINT = 'calendar_same_location';
    END IF;
END;
$$;

CREATE FUNCTION calendar_check_link_locations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM calendar_assert_link_location('participants', NEW.participant_id, NEW.location_id);
    IF TG_TABLE_NAME = 'events' THEN
        PERFORM calendar_assert_link_location('lecturers', NEW.lecturer_id, NEW.location_id);
        PERFORM calendar_assert_link_location('calendars', NEW.calendar_id, NEW.location_id);
        PERFORM calendar_assert_link_location('rooms', NEW.room_id, NEW.location_id);
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER calendar_check_participant_location
BEFORE INSERT OR UPDATE OF "location_id", "participant_id"
ON "calendars" FOR EACH ROW EXECUTE FUNCTION calendar_check_link_locations();

CREATE TRIGGER event_check_link_locations
BEFORE INSERT OR UPDATE OF "location_id", "participant_id", "lecturer_id", "calendar_id", "room_id"
ON "events" FOR EACH ROW EXECUTE FUNCTION calendar_check_link_locations();
