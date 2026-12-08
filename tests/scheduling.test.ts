import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestSlots } from "../src/server/scheduling.ts";

test("excludes partial overlaps and recurring absences", () => {
  const slots = suggestSlots({
    startDate: "2026-12-07",
    endDate: "2026-12-07",
    duration: 45,
    blocked: [{ day_of_week: 0, start_time: "09:30", end_time: "10:15" }],
    booked: [{ date: "2026-12-07", start_time: "10:30", end_time: "11:15" }],
  });
  assert.equal(slots[0]?.start_time, "11:30");
});

test("rejects a zero-length session", () => {
  assert.throws(() => suggestSlots({
    startDate: "2026-12-07", endDate: "2026-12-07", duration: 0,
    blocked: [], booked: [],
  }), RangeError);
});

test("uses historical working hours for both people", () => {
  const slots = suggestSlots({
    startDate: "2026-12-07", endDate: "2026-12-08", duration: 45,
    blocked: [], booked: [],
    participantHours: [{ day_of_week: 0, start_time: "08:30", end_time: "14:00" }],
    lecturerHours: [{ day_of_week: 0, start_time: "12:15", end_time: "16:00" }],
  });
  assert.deepEqual(slots.map((slot) => slot.start_time), ["12:15", "13:15"]);
});


test("uses 09–18 by default and respects an explicit evening window", () => {
  const request = {
    startDate: "2026-12-07", endDate: "2026-12-07", duration: 45, blocked: [], booked: [],
  };
  assert.equal(suggestSlots(request).at(-1)?.start_time, "17:00");
  const evening = suggestSlots({ ...request, earliestStart: "17:30", latestEnd: "19:00" });
  assert.deepEqual(evening.map(({ start_time, end_time }) => [start_time, end_time]), [["17:30", "18:15"]]);
});
