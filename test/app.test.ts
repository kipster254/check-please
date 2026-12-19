import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { readFileSync } from "node:fs";
import { createApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { MemoryStore } from "../src/store/index.js";
import { TokenCipher, verifyHevySignature, signValue, unsignValue } from "../src/crypto.js";

const sampleWorkout = JSON.parse(readFileSync("fixtures/sample-workout.json", "utf8"));
const templates = JSON.parse(readFileSync("fixtures/sample-templates.json", "utf8")) as Array<{ id: string }>;

function makeCfg(baseUrl: string): Config {
  return {
    port: 0, baseUrl, hevyClientId: "cid", hevyClientSecret: "csecret", sessionSecret: "ssecret", tokenKey: "tkey",
    hevyAuthorizeUrl: "https://hevy.test/oauth/authorize", hevyTokenUrl: "https://hevy.test/api/token", hevyApiBase: "https://api.hevy.test",
  };
}

/** A pretend Hevy that answers the calls the app makes. */
function fakeHevy() {
  const calls: string[] = [];
  let tokenNo = 0;
  const workouts = [
    { ...sampleWorkout, id: "w-new", start_time: "2026-12-19T23:00:00Z", end_time: "2026-12-20T00:00:00Z" },
    sampleWorkout,
  ];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    calls.push(`${init?.method ?? "GET"} ${url.pathname}`);
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.host === "hevy.test" && url.pathname === "/api/token") {
      const form = new URLSearchParams(String(init?.body));
      if (form.get("client_secret") !== "csecret") return json({ error: "bad client" }, 401);
      if (form.get("grant_type") === "authorization_code" && form.get("code") !== "good-code") return json({ error: "bad code" }, 400);
      tokenNo++;
      return json({ access_token: `at-${tokenNo}`, refresh_token: `rt-${tokenNo}`, expires_in: 3600, user_id: "user-1", username: "kip_lifts" });
    }
    if (url.host === "api.hevy.test") {
      const auth = new Headers(init?.headers).get("authorization");
      if (!auth?.startsWith("Bearer at-")) return json({ error: "unauthorised" }, 401);
      if (url.pathname === "/v1/user/info") return json({ data: { id: "user-1", weight_unit: "kg", is_pro: false } });
      if (url.pathname === "/v1/workouts/count") return json({ workout_count: 320 });
      if (url.pathname === "/v1/workouts") {
        const size = Number(url.searchParams.get("pageSize") ?? 10);
        return json({ page: 1, page_count: 1, workouts: workouts.slice(0, size) });
      }
      const w = url.pathname.match(/^\/v1\/workouts\/(.+)$/);
      if (w) {
        const found = workouts.find((x) => x.id === decodeURIComponent(w[1]));
        return found ? json(found) : json({ error: "not found" }, 404);
      }
      const t = url.pathname.match(/^\/v1\/exercise_templates\/(.+)$/);
      if (t) return json(templates.find((x) => x.id === t[1]) ?? { id: t[1] });
      if (url.pathname.startsWith("/v1/exercise_history/")) {
        return json({ exercise_history: [{ workout_id: "old", workout_start_time: "2026-01-01T00:00:00Z", weight_kg: 100, reps: 5 }] });
      }
    }
    return json({ error: "unexpected " + url.href }, 500);
  }) as typeof fetch;
  return { fetchFn, calls };
}

async function start() {
  const store = new MemoryStore();
  const hevy = fakeHevy();
  // Bind first so baseUrl matches the real port.
  const holder: { url: string } = { url: "" };
  const http = await import("node:http");
  const server = http.createServer();
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  holder.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const cfg = makeCfg(holder.url);
  const { app, service } = createApp({ cfg, store, fetchFn: hevy.fetchFn });
  server.on("request", app);
  return { store, hevy, cfg, service, base: holder.url, close: () => new Promise((r) => server.close(r)) };
}

const cookieFrom = (res: Response, name: string) => {
  const raw = res.headers.getSetCookie().find((c) => c.startsWith(name + "="));
  return raw ? raw.split(";")[0] : "";
};

test("crypto helpers", () => {
  const body = Buffer.from('{"a":1}');
  const sig = "sha256=" + createHmac("sha256", "k").update(body).digest("hex");
  assert.equal(verifyHevySignature(body, sig, "k"), true);
  assert.equal(verifyHevySignature(body, sig, "other"), false);
  assert.equal(verifyHevySignature(body, undefined, "k"), false);
  assert.equal(unsignValue(signValue("user-1", "s"), "s"), "user-1");
  assert.equal(unsignValue(signValue("user-1", "s") + "x", "s"), null);
  const c = new TokenCipher("key");
  assert.equal(c.decrypt(c.encrypt("secret token")), "secret token");
});

test("full flow: consent, connect, first bill, webhook, refresh, disconnect", async () => {
  const t = await start();
  try {
    // Landing and consent pages
    let res = await fetch(t.base + "/");
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Connect with Hevy/);
    res = await fetch(t.base + "/connect?tz=Asia/Bangkok");
    assert.match(await res.text(), /Before you connect/);

    // No consent, no redirect to Hevy
    res = await fetch(t.base + "/connect", { method: "POST", redirect: "manual", body: new URLSearchParams({ tz: "Asia/Bangkok" }) });
    assert.equal(res.headers.get("location")?.startsWith("/?error="), true);

    // Cross-site post is refused
    res = await fetch(t.base + "/connect", { method: "POST", redirect: "manual", headers: { origin: "https://evil.example" }, body: new URLSearchParams({ consent: "yes" }) });
    assert.equal(res.status, 403);

    // With consent: off to Hevy with a state
    res = await fetch(t.base + "/connect", { method: "POST", redirect: "manual", body: new URLSearchParams({ consent: "yes", tz: "Asia/Bangkok" }) });
    const loc = new URL(res.headers.get("location")!);
    assert.equal(loc.origin + loc.pathname, "https://hevy.test/oauth/authorize");
    assert.equal(loc.searchParams.get("client_id"), "cid");
    assert.equal(loc.searchParams.get("redirect_uri"), t.base + "/oauth/callback");
    const state = loc.searchParams.get("state")!;
    const stateCookie = cookieFrom(res, "cp_state");

    // Wrong state is refused
    res = await fetch(`${t.base}/oauth/callback?code=good-code&state=nope`, { redirect: "manual", headers: { cookie: stateCookie } });
    assert.equal(res.status, 400);

    // Right state: tokens saved encrypted, newest workout billed
    res = await fetch(`${t.base}/oauth/callback?code=good-code&state=${state}`, { redirect: "manual", headers: { cookie: stateCookie } });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get("location"), "/bills/w-new?welcome=1");
    const session = cookieFrom(res, "cp_session");
    const user = await t.store.getUser("user-1");
    assert.ok(user);
    assert.notEqual(user!.accessToken, "at-1");
    assert.equal(user!.timeZone, "Asia/Bangkok");
    const first = await t.store.getBill("user-1", "w-new");
    assert.equal(first?.bill.table, 320);

    // Bill page, image, and someone else can't see it
    res = await fetch(t.base + "/bills/w-new", { headers: { cookie: session } });
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Download image/);
    res = await fetch(t.base + "/bills/w-new.png", { headers: { cookie: session } });
    assert.equal(res.headers.get("content-type"), "image/png");
    res = await fetch(t.base + "/bills/w-new", { redirect: "manual" });
    assert.equal(res.status, 302);

    // Dashboard lists the older workout with its table number
    res = await fetch(t.base + "/bills", { headers: { cookie: session } });
    const dash = await res.text();
    assert.match(dash, /Get the bill/);
    assert.match(dash, /name="table" value="319"/);

    // Webhook: bad signature refused, good one bills the workout
    const body = JSON.stringify({ type: "workout.created", workoutId: "sample-0001", userId: "user-1" });
    res = await fetch(t.base + "/webhook/hevy", { method: "POST", headers: { "content-type": "application/json", "hevy-signature": "sha256=00" }, body });
    assert.equal(res.status, 401);
    const sig = "sha256=" + createHmac("sha256", "csecret").update(body).digest("hex");
    res = await fetch(t.base + "/webhook/hevy", { method: "POST", headers: { "content-type": "application/json", "hevy-signature": sig }, body });
    assert.equal(res.status, 200);
    for (let i = 0; i < 50 && !(await t.store.getBill("user-1", "sample-0001")); i++) await new Promise((r) => setTimeout(r, 20));
    const fromHook = await t.store.getBill("user-1", "sample-0001");
    assert.ok(fromHook);
    assert.equal(fromHook!.bill.totals.records, 2); // 160 and 186 beat the 100 kg history

    // Expired token: refreshed once even with parallel calls
    t.store.users.get("user-1")!.expiresAt = Date.now() - 1000;
    const tokens = await Promise.all([t.service.accessToken("user-1"), t.service.accessToken("user-1")]);
    assert.equal(tokens[0], tokens[1]);
    assert.equal(t.hevy.calls.filter((c) => c === "POST /api/token").length, 2); // code exchange + one refresh

    // Settings
    res = await fetch(t.base + "/settings", { method: "POST", redirect: "manual", headers: { cookie: session }, body: new URLSearchParams({ unit: "lbs", tz: "Europe/Madrid" }) });
    assert.equal((await t.store.getUser("user-1"))!.weightUnit, "lbs");

    // Disconnect deletes everything
    res = await fetch(t.base + "/disconnect", { method: "POST", redirect: "manual", headers: { cookie: session } });
    assert.equal(res.status, 302);
    assert.equal(await t.store.getUser("user-1"), null);
    assert.equal(t.store.bills.size, 0);
  } finally {
    await t.close();
  }
});

test("user who declines on Hevy gets a calm message", async () => {
  const t = await start();
  try {
    const res = await fetch(`${t.base}/oauth/callback?error=access_denied`, { redirect: "manual" });
    assert.match(res.headers.get("location") ?? "", /^\/\?msg=/);
  } finally {
    await t.close();
  }
});
