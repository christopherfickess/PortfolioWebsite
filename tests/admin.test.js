// Tests of the admin API's rules (worker/admin/) against a real local D1 database.
// The page itself is tested in a browser by admin-browser.mjs.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { getPlatformProxy } from "wrangler";
import { ago, fillReply, mailLink, matches, spreadsheet } from "../src/scripts/admin/admin-data.js";
import { newRecoveryCodes } from "../worker/account/recovery.js";
import { PROTECTED_PATHS } from "../worker/admin/index.js";
import worker from "../worker/index.js";

const SITE = "https://portfolio.example";
const folder = mkdtempSync(join(tmpdir(), "admin-"));
let platform, env, ownerEmails;

before(async () => {
  platform = await getPlatformProxy({ persist: { path: folder }, remoteBindings: false });
  for (const file of readdirSync("migrations").sort()) {
    const statements = readFileSync(join("migrations", file), "utf8").replace(/^--.*$/gm, "").split(";").map((text) => text.trim()).filter(Boolean);
    await platform.env.DB.batch(statements.map((text) => platform.env.DB.prepare(text)));
  }
});
after(async () => {
  await platform.dispose();
  rmSync(folder, { recursive: true });
});

const cookies = {};
const run = (sql, ...values) => env.DB.prepare(sql).bind(...values).run();
const ctx = { waitUntil: () => {} };
const as = (who) => ({ cookie: cookies[who] ?? "", origin: SITE });
const get = (path, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { headers: as(who) }), env, ctx);
const post = (path, body, who) => worker.fetch(new Request(`${SITE}/api/account${path}`, { method: "POST", headers: as(who), body: JSON.stringify(body) }), env, ctx);
const contact = (fields = {}, who) => worker.fetch(new Request(`${SITE}/api/contact`, { method: "POST", headers: as(who), body: new URLSearchParams({ "first-name": "Pat", "last-name": "Lee", email: "pat@example.com", message: "Hello\nthere", ...fields }) }), env, ctx);
const answer = async (response, status = 200) => {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
};
const overview = async () => answer(await get("/admin", "owner"));

// Three accounts without a password, which counts as a passkey-only account. Only the owner is an admin.
beforeEach(async () => {
  ownerEmails = [];
  env = {
    ASSETS: { fetch: async (request) => new Response(`file ${new URL(request.url).pathname}`) },
    DB: platform.env.DB,
    ACCOUNT_RATE_LIMIT: { limit: async () => ({ success: true }) }, CONTACT_RATE_LIMIT: { limit: async () => ({ success: true }) },
    CONTACT_EMAIL: { send: async (email) => ownerEmails.push(email) }, CONTACT_TO: "inbox@example.com", CONTACT_FROM: "portfolio@example.com",
  };
  for (const table of ["users", "inbox", "admin_activity", "saved_replies", "sign_ups_paused"]) await run(`DELETE FROM ${table}`);
  for (const name of ["owner", "pat", "eve"]) {
    await run("INSERT INTO users (id, name, created_at) VALUES (?1, ?1, unixepoch())", name);
    await run("INSERT INTO profiles (user_id, email, phone, city, confirmed_at) VALUES (?, ?, '555 0100', 'Oslo', ?)", name, `${name}@example.com`, name === "eve" ? null : 1);
    const { codes, inserts } = await newRecoveryCodes(env, name);
    await env.DB.batch(inserts);
    cookies[name] = (await post("/recover", { code: codes[0] })).headers.get("set-cookie").split(";")[0];
  }
  await run("INSERT INTO admins (user_id, since) VALUES ('owner', 1)");
});

test("to anyone but an admin, every admin action doesn't exist", async () => {
  for (const who of ["nobody", "eve"]) {
    const missing = await answer(await get("/nothing-here", who), 404);
    for (const name of ["GET /api/account/admin", ...PROTECTED_PATHS]) {
      const [method, path] = name.replace("/api/account", "").split(" ");
      assert.deepEqual(await answer(method === "GET" ? await get(path, who) : await post(path, {}, who), 404), missing, `${name} as ${who}`);
    }
  }
  assert.ok(!("admin" in (await answer(await get("", "eve")))));
  assert.equal((await answer(await get("", "owner"))).admin, true);
});

test("the page goes to admins only, isn't kept by the browser, and stays shut when the database is down", async (context) => {
  const page = (who, path = "/admin/") => worker.fetch(new Request(`${SITE}${path}`, { headers: as(who) }), env);
  const missing = await (await page("nobody", "/no-such-page")).text();
  assert.equal(missing, "file /404/", "the site's own page, built from src/pages/404.astro");
  for (const path of ["/admin", "/admin/", "/admin/index.html"]) {
    for (const who of ["nobody", "eve"]) {
      const response = await page(who, path);
      assert.deepEqual([response.status, await response.text()], [404, missing]);
    }
  }
  const shown = await page("owner");
  assert.deepEqual([shown.status, await shown.text(), shown.headers.get("cache-control")], [200, "file /admin/", "private, no-store"]);
  await run("DELETE FROM admins");
  assert.equal((await page("owner")).status, 404, "a removed admin is out at once");
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR"); } };
  assert.equal((await page("owner")).status, 404);
});

test("an admin with a password needs the authenticator app too", async () => {
  await run("INSERT INTO passwords (user_id, hash, changed_at) VALUES ('owner', 'x', 1)");
  assert.deepEqual(await overview(), { state: "needs-two-steps" });
  await answer(await post("/admin/sign-ups", { paused: true }, "owner"), 403);
  await run("INSERT INTO authenticators (user_id, secret, confirmed_at) VALUES ('owner', 'x', 1)");
  assert.equal((await overview()).state, "ok");
});

test("messages are kept for the admins, can be marked and deleted, and go after a year", async () => {
  assert.equal((await contact()).status, 200);
  assert.equal((await contact({ message: "Second" }, "pat")).status, 200);
  let { messages } = await overview();
  assert.deepEqual(messages.map(({ name, account, message, status }) => [name, account, message, status]), [["Pat Lee", "pat", "Second", "new"], ["Pat Lee", null, "Hello\nthere", "new"]]);
  await answer(await post("/admin/messages/mark", { id: messages[0].id, status: "answered" }, "owner"));
  await answer(await post("/admin/messages/mark", { id: messages[0].id, status: "other" }, "owner"), 400);
  await answer(await post("/admin/messages/mark", { id: 999, status: "new" }, "owner"), 404);
  assert.deepEqual((await overview()).messages.map(({ status }) => status), ["new", "answered"], "answered ones are last");
  await answer(await post("/admin/messages/delete", { id: messages[1].id }, "owner"));
  await contact({ message: "Old" });
  await run("UPDATE inbox SET created_at = created_at - 366 * 24 * 3600 WHERE message = 'Old'");
  ({ messages } = await overview());
  assert.deepEqual(messages.map(({ message }) => message), ["Second"]);
});

test("a bot's message isn't kept, and a real one still goes out when it can't be kept", async (context) => {
  await contact({ "bot-field": "spam" });
  assert.deepEqual((await overview()).messages, []);
  context.mock.method(console, "error", () => {});
  env.DB = { prepare: () => { throw new Error("D1_ERROR: daily limit"); } };
  assert.equal((await contact()).status, 200);
  assert.equal(ownerEmails.length, 1);
});

test("the sender can download what is kept, and deleting their account removes it", async () => {
  await contact({ message: "From Pat" }, "pat");
  await contact({ message: "From a stranger" });
  const own = (await answer(await get("", "pat"))).messages;
  await post("/messages/remove", { id: own[0].id }, "pat");
  const data = await answer(await get("/data", "pat"));
  assert.deepEqual([data.pastMessages, data.messagesIReceived.map(({ message }) => message)], [[], ["From Pat"]]);
  await answer(await post("/delete", {}, "pat"));
  assert.deepEqual((await overview()).messages.map(({ message }) => message), ["From a stranger"]);
});

test("the list of accounts leaves out what the privacy page says stays private", async () => {
  await post("/saved", { project: "starlight" }, "pat");
  await run("UPDATE saved_projects SET notes = 'a private note'");
  await contact({}, "pat");
  const { people, counts, popular } = await overview();
  const pat = people.find(({ name }) => name === "pat");
  assert.deepEqual([pat.email, pat.confirmed, pat.projects, pat.messages, pat.admin], ["pat@example.com", true, ["starlight"], 1, false]);
  assert.deepEqual([counts, popular], [{ everyone: 3, recent: 3 }, [{ project: "starlight", count: 1 }]]);
  assert.doesNotMatch(JSON.stringify(people), /private note|555 0100|Oslo/);
});

test("deleting an account needs a recent sign-in, takes everything along, and never works on an admin", async () => {
  await contact({}, "pat");
  await run("UPDATE sessions SET verified_at = 1 WHERE user_id = 'owner'");
  assert.equal((await answer(await post("/admin/people/delete", { id: "pat" }, "owner"), 403)).code, "verify");
  await run("UPDATE sessions SET verified_at = unixepoch() WHERE user_id = 'owner'");
  await answer(await post("/admin/people/delete", { id: "owner" }, "owner"), 400);
  await answer(await post("/admin/people/delete", { id: "pat" }, "owner"));
  await answer(await post("/admin/people/delete", { id: "pat" }, "owner"), 404);
  const { people, messages } = await overview();
  assert.deepEqual([people.map(({ name }) => name).sort(), messages], [["eve", "owner"], []]);
  assert.equal((await answer(await get("", "pat"))).signedIn, false);
});

test("paused sign-up refuses every way to make an account, and signing in still works", async () => {
  await answer(await post("/admin/sign-ups", { paused: true }, "owner"));
  assert.equal((await answer(await get("", "nobody"))).paused, true);
  for (const path of ["/sign-up/options", "/sign-up", "/sign-up/password"]) assert.match((await answer(await post(path, { username: "newbie", email: "n@example.com", password: "long enough words" }), 403)).error, /paused/);
  assert.equal((await answer(await get("", "pat"))).signedIn, true);
  await answer(await post("/admin/sign-ups", { paused: false }, "owner"));
  assert.ok(!("paused" in (await answer(await get("", "nobody")))));
});

test("replies can be added, changed and deleted", async () => {
  await answer(await post("/admin/replies/save", { name: "Hello", text: "Hi {name}\r\nthere" }, "owner"));
  assert.equal((await answer(await post("/admin/replies/save", { name: " ", text: "x" }, "owner"), 400)).field, "name");
  assert.equal((await answer(await post("/admin/replies/save", { name: "x", text: "x".repeat(1001) }, "owner"), 400)).field, "text");
  const [{ id, text }] = (await overview()).replies;
  assert.equal(text, "Hi {name}\nthere");
  await answer(await post("/admin/replies/save", { id, name: "Bye", text: "Bye" }, "owner"));
  assert.deepEqual((await overview()).replies, [{ id, name: "Bye", text: "Bye" }]);
  await answer(await post("/admin/replies/delete", { id }, "owner"));
  await answer(await post("/admin/replies/save", { id, name: "Bye", text: "Bye" }, "owner"), 404);
});

test("the activity list says who changed what, without keeping names", async () => {
  await contact();
  const [{ id }] = (await overview()).messages;
  await post("/admin/messages/mark", { id, status: "later" }, "owner");
  await post("/admin/messages/mark", { id, status: "wrong" }, "owner");
  await post("/admin/people/delete", { id: "eve" }, "owner");
  const { activity } = await answer(await get("/admin/activity", "owner"));
  assert.deepEqual(activity.map(({ who, action, title }) => [who, action, title]), [["owner", "account-deleted", null], ["owner", "message-later", "Pat Lee"]]);
  const stored = JSON.stringify((await env.DB.prepare("SELECT action, subject FROM admin_activity").all()).results);
  assert.doesNotMatch(stored, /Pat|eve/);
});

test("the page's own sums: dates, searching, replies, email links and spreadsheets", () => {
  const now = new Date(2027, 5, 12, 0, 30);
  assert.deepEqual([new Date(2027, 5, 12), new Date(2027, 5, 11, 23), new Date(2027, 5, 7), new Date(2027, 1, 1)].map((date) => ago(date / 1000, now)), ["today", "yesterday", "5 days ago", "on Feb 1, 2027"]);
  assert.ok(matches("jose HELLO", "Jos\u00e9 Ruiz hello there") && !matches("jose bye", "Jos\u00e9 hello"));
  assert.equal(fillReply("Hi {name}, {name}", "$& Lee"), "Hi $&, $&");
  assert.equal(new URL(mailLink("a&b?c@example.com", "Hi & bye\nx")).searchParams.get("body"), "Hi & bye\r\nx");
  assert.ok(mailLink("a&b?c@example.com").startsWith("mailto:a%26b%3Fc%40example.com?subject="));
  assert.equal(spreadsheet({ a: "A", b: "B" }, [{ a: "=1+1", b: 'say "hi"' }]), `\ufeff"A","B"\r\n"'=1+1","say ""hi"""\r\n`);
});
