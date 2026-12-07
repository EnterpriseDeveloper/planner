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
  assert.equal(slots[0]?.start_time, "12:00");
});

test("rejects a zero-length session", () => {
  assert.throws(() => suggestSlots({
    startDate: "2026-12-07", endDate: "2026-12-07", duration: 0,
    blocked: [], booked: [],
  }), RangeError);
});
