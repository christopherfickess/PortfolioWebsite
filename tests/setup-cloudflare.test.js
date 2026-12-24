// Tests for tools/setup-cloudflare.mjs against a fake Cloudflare. Run: npm test
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { setUpCloudflare } from "../tools/setup-cloudflare.mjs";

const DOMAIN = "site.example";
const senderRecords = [
  { type: "MX", name: `cf-bounce.${DOMAIN}`, content: "mail.example", priority: 10 },
  { type: "TXT", name: `cf-bounce.${DOMAIN}`, content: "v=spf1 -all" },
  { type: "TXT", name: `_dmarc.${DOMAIN}`, content: "v=DMARC1; p=reject;" },
];

let account;
let messages;
let warnings;
beforeEach(() => {
  account = { zones: [{ id: "zone1", account: { id: "account1" } }], senders: [], dns: [], inboxes: [], created: [] };
  messages = [];
  warnings = [];
});

// Answers like Cloudflare does, and remembers what was created.
async function call(path, body) {
  const url = new URL(path, "https://fake");
  if (body) account.created.push(url.pathname);
  if (url.pathname === "/zones") return account.zones;
  if (url.pathname.endsWith("/dns")) return senderRecords;
  if (url.pathname.endsWith("/email/sending/subdomains")) {
    if (!body) return account.senders;
    const sender = { ...body, enabled: true, tag: "sender1" };
    account.senders.push(sender);
    return sender;
  }
  if (url.pathname.endsWith("/dns_records")) {
    if (body) return account.dns.push(body);
    return account.dns.filter((record) => record.type === url.searchParams.get("type") && record.name === url.searchParams.get("name"));
  }
  if (url.pathname.endsWith("/email/routing/addresses")) {
    if (!body) return account.inboxes;
    const inbox = { ...body, verified: null };
    account.inboxes.push(inbox);
    return inbox;
  }
  throw new Error(`Unexpected call: ${path}`);
}
const run = (options) =>
  setUpCloudflare({ call, domain: DOMAIN, inbox: "owner@inbox.example", hasUptimeKey: true, hasAnalyticsToken: true, log: (text) => messages.push(text), warn: (text) => warnings.push(text), ...options });

test("setup: a new account gets everything, and a second run changes nothing", async () => {
  assert.equal(await run(), "account1");
  assert.equal(account.dns.length, 3);
  assert.equal(account.dns[0].priority, 10);
  assert.equal(account.inboxes.length, 1);
  assert.match(warnings.join(), /One click left/);

  account.created = [];
  warnings = [];
  account.dns[1].content = '"v=spf1 " "-all"'; // Cloudflare splits long TXT records like this
  account.inboxes[0].verified = "2026-12-24";
  await run();
  assert.deepEqual(account.created, []);
  assert.deepEqual(warnings, []);
});

test("setup: an existing DMARC record is left alone", async () => {
  account.dns.push({ type: "TXT", name: `_dmarc.${DOMAIN}`, content: '"v=DMARC1; p=none;"' });
  await run();
  assert.equal(account.dns.filter((record) => record.name.startsWith("_dmarc.")).length, 1);
});

test("setup: missing secrets and email problems warn but don't stop the deploy", async () => {
  const failingEmail = (path, body) => (path.includes("/email/") ? Promise.reject(new Error("no permission")) : call(path, body));
  assert.equal(await run({ call: failingEmail }), "account1");
  assert.equal(warnings.length, 2);

  warnings = [];
  assert.equal(await run({ inbox: undefined, hasUptimeKey: false, hasAnalyticsToken: false }), "account1");
  assert.match(warnings.join(), /CONTACT_TO.*UPTIMEROBOT_API_KEY.*CLOUDFLARE_ANALYTICS_TOKEN/);
});

test("setup: a token that can't see the domain stops the run", async () => {
  account.zones = [];
  await assert.rejects(run(), /can't see site\.example/);
});

test("setup: the inbox address is never printed", async () => {
  await run();
  assert.doesNotMatch([...messages, ...warnings].join(), /owner@/);
});
