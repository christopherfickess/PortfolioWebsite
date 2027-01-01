// Tests for the server code in worker/, with email, UptimeRobot, Cloudflare and the cache faked. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import worker from "../worker/index.js";

const SITE = "https://portfolio.example";
const goodForm = { "first-name": "Pat", "last-name": "Lee", email: "pat@example.com", message: "Hello there", "bot-field": "" };

let sentEmails;
let env;
beforeEach(() => {
  sentEmails = [];
  env = {
    CONTACT_FROM: "form@portfolio.example",
    CONTACT_TO: "owner@portfolio.example",
    CONTACT_EMAIL: { send: async (message) => sentEmails.push(message) },
    CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    UPTIMEROBOT_API_KEY: "test-key",
  };
});

const postForm = (fields, origin = SITE) =>
  worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: { origin }, body: new URLSearchParams(fields) }), env);

test("contact: a good message is emailed, with replies going to the visitor", async () => {
  assert.equal((await postForm(goodForm)).status, 200);
  assert.equal(sentEmails.length, 1);
  assert.equal(sentEmails[0].to, "owner@portfolio.example");
  assert.deepEqual(sentEmails[0].replyTo, { email: "pat@example.com", name: "Pat Lee" });
  assert.match(sentEmails[0].text, /Hello there/);
});

test("contact: bad input, other sites, bots and floods send nothing", async () => {
  assert.equal((await postForm({ ...goodForm, email: "not-an-email" })).status, 400);
  assert.equal((await postForm({ ...goodForm, "first-name": " " })).status, 400);
  assert.equal((await postForm({ ...goodForm, message: "x".repeat(5001) })).status, 400);
  assert.equal((await postForm(goodForm, "https://evil.example")).status, 403);
  assert.equal((await postForm({ ...goodForm, "bot-field": "spam" })).status, 200);
  assert.equal((await worker.fetch(new Request(`${SITE}/api/contact`), env)).status, 405);
  env.CONTACT_RATE_LIMIT.limit = async () => ({ success: false });
  assert.equal((await postForm(goodForm)).status, 429);
  assert.equal(sentEmails.length, 0);
});

test("contact: line breaks in a name cannot add email headers", async () => {
  await postForm({ ...goodForm, "first-name": "Pat\r\nBcc: someone@example.com" });
  assert.doesNotMatch(sentEmails[0].subject, /[\r\n]/);
});

test("contact: a missing inbox or a failed send is reported as an error", async () => {
  env.CONTACT_EMAIL.send = async () => { throw new Error("not verified"); };
  assert.equal((await postForm(goodForm)).status, 502);
  delete env.CONTACT_TO;
  assert.equal((await postForm(goodForm)).status, 503);
});

test("uptime: fetched once, then cached, and the old answer covers a failed refresh", async (context) => {
  let stored;
  globalThis.caches = { default: { match: async () => stored?.clone(), put: async (key, response) => { stored = response; } } };
  let upstreamCalls = 0;
  let upstreamWorks = true;
  context.mock.method(globalThis, "fetch", async (url) => {
    upstreamCalls += 1;
    if (!upstreamWorks) return new Response("", { status: 429 });
    return Response.json(url.includes("/stats/uptime") ? { uptime: 99.9, incident_count: 1 } : { data: [{ id: 7, friendlyName: "Home", status: "UP", secretField: "private" }] });
  });
  const getUptime = () => worker.fetch(new Request(`${SITE}/api/uptime`), env, { waitUntil: (promise) => promise });

  const first = await getUptime();
  assert.equal(first.headers.get("x-data-cache"), "miss");
  const { monitors } = await first.json();
  assert.equal(monitors[0].status, "up");
  assert.equal(monitors[0].uptimePercent30d, 99.9);
  assert.equal("secretField" in monitors[0], false, "only the listed fields are sent to the browser");

  assert.equal((await getUptime()).headers.get("x-data-cache"), "hit");
  assert.equal(upstreamCalls, 2);

  upstreamWorks = false;
  context.mock.method(Date, "now", () => new Date().getTime() + 200000);
  const stale = await getUptime();
  assert.equal(stale.status, 200);
  assert.equal(stale.headers.get("x-data-cache"), "stale");

  stored = undefined;
  assert.equal((await getUptime()).status, 502);
  delete env.UPTIMEROBOT_API_KEY;
  assert.equal((await getUptime()).status, 503);
});

test("uptime: the portfolio's numbers start after its launch, other monitors use 30 days", async (context) => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  context.mock.method(Date, "now", () => new Date("2026-12-26T00:00:00Z").getTime());
  const statsFrom = {};
  const oldIncident = { startedAt: "2026-12-13T10:14:10.737Z", endedAt: null };
  context.mock.method(globalThis, "fetch", async (url) => {
    const { pathname, searchParams } = new URL(url);
    if (pathname.endsWith("/stats/uptime")) {
      statsFrom[pathname.split("/").at(-3)] = searchParams.get("from");
      return Response.json({ uptime: 100, incident_count: 0 });
    }
    const shared = { status: "UP", createDateTime: "2026-11-02T03:00:58.000Z", lastIncident: oldIncident };
    return Response.json({ data: [{ id: 1, url: "https://fickess.starlight-dogfood.me/", ...shared }, { id: 2, url: "https://example.com/", ...shared }] });
  });
  const response = await worker.fetch(new Request(`${SITE}/api/uptime`), env, { waitUntil: (promise) => promise });
  const [portfolio, other] = (await response.json()).monitors;

  assert.equal(statsFrom[1], "2026-12-25T00:00:00.000Z");
  assert.equal(portfolio.countedSince, "2026-12-25T00:00:00.000Z");
  assert.equal(portfolio.lastIncident, null);
  assert.equal(statsFrom[2], "2026-11-26T00:00:00.000Z");
  assert.equal(other.countedSince, null);
  assert.deepEqual(other.lastIncident, oldIncident);
});

test("metrics: hours without requests are filled in, and only the shown numbers are sent", async (context) => {
  let stored;
  globalThis.caches = { default: { match: async () => stored?.clone(), put: async (key, response) => { stored = response; } } };
  env.CLOUDFLARE_ANALYTICS_TOKEN = "analytics-token";
  env.CLOUDFLARE_ACCOUNT_ID = "account1";
  context.mock.method(Date, "now", () => Date.parse("2026-12-24T13:40:00Z"));
  let account = {
    hourly: [
      { dimensions: { datetimeHour: "2026-12-23T14:00:00Z" }, sum: { requests: 30, errors: 0 } },
      { dimensions: { datetimeHour: "2026-12-24T13:00:00Z" }, sum: { requests: 10, errors: 1 } },
    ],
    overall: [{ quantiles: { cpuTimeP50: 272, cpuTimeP99: 861 } }],
  };
  const calls = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push(options);
    return Response.json({ data: { viewer: { accounts: [account] } }, errors: null });
  });
  const getMetrics = () => worker.fetch(new Request(`${SITE}/api/metrics`), env, { waitUntil: (promise) => promise });

  const first = await getMetrics();
  const text = await first.text();
  const metrics = JSON.parse(text);
  assert.equal(metrics.hours.length, 24);
  assert.deepEqual(metrics.hours[0], { start: "2026-12-23T14:00:00.000Z", requests: 30 });
  assert.equal(metrics.hours[1].requests, 0);
  assert.equal(metrics.hours[23].requests, 10);
  assert.equal(metrics.requests, 40);
  assert.equal(metrics.errorRate, 0.025);
  assert.deepEqual(metrics.cpuMicroseconds, { p50: 272, p99: 861 });
  assert.doesNotMatch(text, /account1|analytics-token/);
  assert.equal(calls[0].headers.Authorization, "Bearer analytics-token");

  assert.equal((await getMetrics()).headers.get("x-data-cache"), "hit");
  assert.equal(calls.length, 1);

  stored = undefined;
  account = { hourly: [], overall: [] };
  const quiet = await (await getMetrics()).json();
  assert.equal(quiet.requests, 0);
  assert.equal(quiet.errorRate, null);
  assert.equal(quiet.cpuMicroseconds.p50, null);
});

test("metrics: a refused token or missing setup is an error, without Cloudflare's details", async (context) => {
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  context.mock.method(console, "error", () => {});
  context.mock.method(globalThis, "fetch", async () => Response.json({ data: null, errors: [{ message: "not authorized for account1" }] }));
  const getMetrics = () => worker.fetch(new Request(`${SITE}/api/metrics`), env, { waitUntil: (promise) => promise });
  assert.equal((await getMetrics()).status, 503);
  env.CLOUDFLARE_ANALYTICS_TOKEN = "analytics-token";
  env.CLOUDFLARE_ACCOUNT_ID = "account1";
  const refused = await getMetrics();
  assert.equal(refused.status, 502);
  assert.doesNotMatch(await refused.text(), /account1/);
});

test("metrics: each other site's Worker has its own address and cache, and other names are refused", async (context) => {
  const stored = new Map();
  globalThis.caches = { default: { match: async (key) => stored.get(key)?.clone(), put: async (key, response) => { stored.set(key, response); } } };
  env.CLOUDFLARE_ANALYTICS_TOKEN = "analytics-token";
  env.CLOUDFLARE_ACCOUNT_ID = "account1";
  const askedFor = [];
  context.mock.method(globalThis, "fetch", async (url, options) => {
    askedFor.push(JSON.parse(options.body).variables.worker);
    return Response.json({ data: { viewer: { accounts: [{ hourly: [], overall: [] }] } }, errors: null });
  });
  const get = (path) => worker.fetch(new Request(SITE + path), env, { waitUntil: (promise) => promise });

  assert.equal((await get("/api/metrics")).status, 200);
  assert.equal((await get("/api/metrics/travel-advisor")).status, 200);
  assert.equal((await get("/api/metrics/photography-studio")).status, 200);
  assert.equal((await get("/api/metrics/storefront")).status, 200);
  assert.deepEqual(askedFor, ["portfoliowebsite", "travel-advisor", "photography-studio", "storefront"]);
  assert.equal(stored.size, 4);

  assert.equal((await get("/api/metrics/someone-else")).status, 404);
  assert.equal(askedFor.length, 4);
});

test("an address that doesn't exist: the site's own page with status 404, and plain text under /api/", async () => {
  env.ASSETS = { fetch: async (request) => new Response(`file ${new URL(request.url).pathname}`, { headers: { "x-frame-options": "SAMEORIGIN" } }) };
  const page = await worker.fetch(new Request(`${SITE}/no/such/page`), env);
  assert.deepEqual([page.status, await page.text(), page.headers.get("x-frame-options")], [404, "file /404/", "SAMEORIGIN"]);
  const api = await worker.fetch(new Request(`${SITE}/api/nothing`), env);
  assert.deepEqual([api.status, await api.text()], [404, "Not found"]);
});
