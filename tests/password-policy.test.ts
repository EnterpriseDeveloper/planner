import assert from "node:assert/strict";
import test from "node:test";
import { minimumPasswordLength } from "../src/server/password-policy.ts";

test("uses a minimum of eight characters in Preview and Production", () => {
  assert.equal(minimumPasswordLength("preview"), 8);
  assert.equal(minimumPasswordLength("production"), 8);
});

test("uses the local minimum for development and unspecified environments", () => {
  assert.equal(minimumPasswordLength("development"), 14);
  assert.equal(minimumPasswordLength(""), 14);
  assert.equal(minimumPasswordLength("unknown"), 14);
});
