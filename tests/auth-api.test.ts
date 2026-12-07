import assert from "node:assert/strict";
import { test } from "node:test";

const baseUrl = process.env.CALENDAR_TEST_URL;
const email = process.env.CALENDAR_TEST_EMAIL;
const password = process.env.CALENDAR_TEST_PASSWORD;

test("anonymous users are redirected and calendar endpoints require a session", { skip: !baseUrl }, async () => {
  const page = await fetch(baseUrl + "/", { redirect: "manual" });
  assert.equal(page.status, 307);
  assert.equal(page.headers.get("location"), "/login");
  assert.doesNotMatch(await page.text(), /Neuer Termin/);

  for (const [path, method] of [["events", "GET"], ["events", "POST"], ["export/pdf", "GET"], ["ai/schedule-suggestions", "POST"]]) {
    const response = await fetch(baseUrl + "/api/" + path, { method });
    assert.equal(response.status, 401, path);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
  const health = await fetch(baseUrl + "/api/health");
  assert.equal(health.status, 200);
});

test("staff sessions reject cross-origin writes and are revoked on sign-out", {
  skip: !(baseUrl && email && password),
}, async () => {
  const post = (path: string, origin: string, body: unknown, cookie?: string) => fetch(baseUrl + path, {
    method: "POST",
    headers: { "content-type": "application/json", origin, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
    redirect: "manual",
  });
  const blockedSignup = await post("/api/auth/sign-up/email", baseUrl!, { email, password });
  assert.equal(blockedSignup.status, 404);
  const credentials = { email, password };
  const failed = await post("/api/auth/sign-in/email", baseUrl!, { email, password: password + "invalid" });
  assert.equal(failed.status, 401);
  const signedIn = await post("/api/auth/sign-in/email", baseUrl!, credentials);
  assert.equal(signedIn.status, 200, await signedIn.clone().text());
  const setCookie = signedIn.headers.getSetCookie().find((item) => item.includes("session_token="));
  assert.ok(setCookie);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /SameSite=Lax/i);
  const cookie = setCookie.split(";")[0];

  const data = await fetch(baseUrl + "/api/events", { headers: { cookie } });
  assert.equal(data.status, 200);
  const crossOrigin = await post("/api/events", "https://example.invalid", {}, cookie);
  assert.equal(crossOrigin.status, 403);
  const logout = await post("/api/auth/sign-out", baseUrl!, {}, cookie);
  assert.equal(logout.status, 200, await logout.clone().text());
  const revoked = await fetch(baseUrl + "/api/events", { headers: { cookie } });
  assert.equal(revoked.status, 401);
});
