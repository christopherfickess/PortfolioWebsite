// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setUpCloudflare } from "../tools/setup-cloudflare.mjs";

const DOMAIN = "site.example";

let account;
let messages;
let warnings;
beforeEach(() => {
  account = { zones: [{ id: "zone1", account: { id: "account1" } }], senders: [], inboxes: [], databases: [], widgets: [], created: [] };
  messages = [];
  warnings = [];
});

// Answers like Cloudflare does, and remembers what was created.
async function call(path, body) {
  const url = new URL(path, "https://fake");
  if (body) account.created.push(url.pathname);
  if (url.pathname === "/zones") return account.zones;
  if (url.pathname.endsWith("/email/sending/subdomains")) {
    if (!body) return account.senders;
    const sender = { ...body, enabled: true };
    account.senders.push(sender);
    return sender;
  }
  if (url.pathname.endsWith("/email/routing/addresses")) {
    if (!body) return account.inboxes;
    const inbox = { ...body, verified: null };
    account.inboxes.push(inbox);
    return inbox;
  }
  if (url.pathname.endsWith("/d1/database")) {
    if (body) account.databases.push(body);
    return account.databases;
  }
  if (url.pathname.includes("/challenges/widgets")) {
    if (body) account.widgets.push({ ...body, sitekey: "site-key", secret: "bot-secret" });
    return url.pathname.endsWith("/widgets") && !body ? account.widgets.map(({ secret, ...widget }) => widget) : account.widgets[0];
  }
  throw new Error(`Unexpected call: ${path}`);
}
const run = (options) =>
  setUpCloudflare({ call, domain: DOMAIN, host: `www.${DOMAIN}`, database: "accounts", inbox: "owner@inbox.example", hasUptimeKey: true, hasAnalyticsToken: true, hasResendKey: true, log: (text) => messages.push(text), warn: (text) => warnings.push(text), ...options });

test("setup: a new account gets everything, and a second run changes nothing", async () => {
  assert.deepEqual(await run(), { accountId: "account1", botCheck: { sitekey: "site-key", secret: "bot-secret" } });
  assert.deepEqual([account.databases[0].name, account.widgets[0].domains], ["accounts", [`www.${DOMAIN}`]]);
  assert.equal(account.senders[0].name, DOMAIN);
  assert.equal(account.inboxes.length, 1);
  assert.match(warnings.join(), /One click left/);

  account.created = [];
  warnings = [];
  account.inboxes[0].verified = "2026-12-24";
  assert.equal((await run()).botCheck.secret, "bot-secret");
  assert.deepEqual(account.created, []);
  assert.deepEqual(warnings, []);
});

test("setup: missing secrets and email problems warn but don't stop the deploy", async () => {
  const failingEmail = (path, body) => (path.includes("/email/") ? Promise.reject(new Error("no permission")) : call(path, body));
  assert.equal((await run({ call: failingEmail })).accountId, "account1");
  assert.equal(warnings.length, 2);

  warnings = [];
  assert.equal((await run({ inbox: undefined, hasUptimeKey: false, hasAnalyticsToken: false, hasResendKey: false })).accountId, "account1");
  assert.match(warnings.join(), /CONTACT_TO.*UPTIMEROBOT_API_KEY.*CLOUDFLARE_ANALYTICS_TOKEN.*RESEND_API_KEY/);
});

test("setup: no permission for the bot check warns, and none for the database stops the deploy", async () => {
  const refusing = (part) => (path, body) => (path.includes(part) ? Promise.reject(new Error("no permission")) : call(path, body));
  assert.equal((await run({ call: refusing("/challenges/") })).botCheck, undefined);
  assert.match(warnings.join(), /Turnstile > Edit/);
  await assert.rejects(run({ call: refusing("/d1/") }), /D1 > Edit/);
});

test("setup: a token that can't see the domain stops the run", async () => {
  account.zones = [];
  await assert.rejects(run(), /can't see site\.example/);
});

test("setup: the inbox address and the bot check's secret are never printed", async () => {
  await run();
  assert.doesNotMatch([...messages, ...warnings].join(), /owner@|bot-secret/);
});
