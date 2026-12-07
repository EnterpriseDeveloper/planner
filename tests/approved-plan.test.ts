import assert from "node:assert/strict";
import { test } from "node:test";
import { planSessions } from "../src/server/approved-plan.ts";

test("the approved budget overrides manual counts and allocates only known topics", () => {
  const plan = planSessions({
    approvedUnits: 6, programUnits: 8, duration: 90, fallbackCount: 20,
    topics: [
      { title: "Grundlagen", suggested_ue: 6, order: 0 },
      { title: "Vertiefung", suggested_ue: 2, order: 1 },
    ],
  });
  assert.equal(plan.count, 3);
  assert.equal(plan.adjustment, 0.75);
  assert.deepEqual(plan.assignTopics(plan.count), ["Grundlagen", "Grundlagen", "Vertiefung"]);
});

test("uses the program default and never exceeds the approved minutes", () => {
  const input = { programUnits: 5, duration: 90, fallbackCount: 1, topics: [] };
  assert.equal(planSessions(input).count, 2);
  assert.equal(planSessions({ ...input, approvedUnits: 1 }).count, 0);
  assert.equal(planSessions({ ...input, programUnits: undefined }).count, 1);
});
