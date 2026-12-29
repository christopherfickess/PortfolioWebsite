// The admin page from start to finish in a real browser: adding an admin, answering messages, the
// accounts, saved replies and pausing sign-up. Runs against the real Worker and a throwaway local
// database, and nothing leaves this machine. SHOTS=folder saves screenshots.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { PRESETS } from "../src/data/presets.js";

const PORT = 4538, BASE = `http://localhost:${PORT}`;
const folder = mkdtempSync(join(tmpdir(), "admin-"));
const wrangler = "node_modules/wrangler/bin/wrangler.js";
const migrated = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--local", "--persist-to", folder], { encoding: "utf8" });
assert.equal(migrated.status, 0, migrated.stderr);
// Stands in for Resend, which sends the emails to visitors.
const visitorEmails = [];
createServer((request, response) => {
  let body = "";
  request.on("data", (part) => (body += part)).on("end", () => { visitorEmails.push(JSON.parse(body)); response.setHeader("content-type", "application/json"); response.end('{"id":"1"}'); });
}).listen(4539);
const until = async (what, check) => {
  for (let i = 0; i < 80; i++) { const found = await check(); if (found) return found; await new Promise((r) => setTimeout(r, 250)); }
  throw new Error(`Waited too long for ${what}`);
};
const pinFor = (address) => until(`a PIN for ${address}`, () => visitorEmails.find(({ to, subject }) => to[0] === address && subject.includes("is your PIN"))?.subject.slice(0, 6));
const server = spawn(process.execPath, [wrangler, "dev", "--port", String(PORT), "--host", `localhost:${PORT}`, "--upstream-protocol", "http", "--persist-to", folder, "--var", "CONTACT_TO:inbox@example.com", "--var", "RESEND_API_KEY:test", "--var", "RESEND_URL:http://localhost:4539/", "--var", "REPLIES_ON:yes", "--show-interactive-dev-session=false"], { stdio: "ignore" });
process.on("exit", () => { server.kill(); rmSync(folder, { recursive: true, force: true }); });
for (let i = 0; ; i++) { try { if ((await fetch(`${BASE}/api/account`)).ok) break; } catch {} if (i > 120) throw new Error("wrangler dev did not start"); await new Promise((r) => setTimeout(r, 500)); }

const ok = (message) => console.log("ok " + message);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-sandbox"] });
let addresses = 0;

// A person with a browser of their own, signed up with a passkey.
async function person(name) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  // Every request counts towards one visitor's limit of 30 a minute, and this run is faster than any person.
  await context.setExtraHTTPHeaders({ "cf-connecting-ip": `10.1.0.${++addresses}` });
  const heading = (text) => page.locator(".account h2", { hasText: text }).first().waitFor();
  const status = (text) => page.locator(".account-status, .form-error, .field-error", { hasText: text }).first().waitFor().catch(async () => { throw new Error(`Expected "${text}", but the page says "${(await page.locator(".account-status, .form-error, .field-error").allTextContents()).join(" ")}"`); });
  await page.goto(`${BASE}/account/#sign-up`);
  await page.fill("[name=username]", name);
  await page.fill("[name=email]", `${name.toLowerCase()}@example.com`);
  await page.click("[data-action=passkey]");
  await heading("Save your backup codes");
  await page.check("[data-form=saved] input");
  await page.click("[data-form=saved] button");
  await page.fill("[name=code]", await pinFor(`${name.toLowerCase()}@example.com`));
  await page.click("[data-form=email-pin] [type=submit]");
  await status("address is confirmed");
  await heading(`Hello, ${name}`);
  return { page, heading, status, close: async () => { assert.deepEqual(errors, []); await context.close(); } };
}
async function shot(page, name, width = 1280) {
  if (!process.env.SHOTS) return;
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(process.env.SHOTS, `${name}.png`), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
}
const axeSource = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
async function readable(page) {
  // A button under the mouse changes color for a moment, and can't be measured then.
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  await page.evaluate(axeSource);
  const { violations } = await page.evaluate(() => axe.run("main, .account", { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }));
  assert.deepEqual(violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.target).join(", ")}`), []);
}
async function fitsPhone(page) {
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), "the page fits a phone");
  await page.setViewportSize({ width: 1280, height: 900 });
}

try {
  const chris = await person("Chris"), pat = await person("Pat");
  {
    // To everyone else, the page is one that doesn't exist, whether or not they are signed in.
    const look = async ({ request }, path) => { const response = await request.get(BASE + path, { maxRedirects: 0 }); return [response.status(), await response.text(), Object.keys(response.headers()).sort()]; };
    const missing = await look(pat.page.context(), "/nothing-here/");
    assert.equal(missing[0], 404);
    const stranger = await browser.newContext();
    for (const context of [stranger, pat.page.context(), chris.page.context()]) for (const path of ["/admin", "/admin/", "/admin/index.html"]) assert.deepEqual(await look(context, path), missing, path);
    await stranger.close();
    assert.doesNotMatch(await (await fetch(`${BASE}/sitemap.xml`)).text(), /admin/);
    // The workflow adds admins by username, however it is capitalised.
    const admins = (action, username) => {
      writeFileSync(join(folder, "event.json"), JSON.stringify({ inputs: { action, username } }));
      return spawnSync(process.execPath, ["tools/admins.mjs", "--local", "--persist-to", folder], { encoding: "utf8", env: { ...process.env, GITHUB_EVENT_PATH: join(folder, "event.json") } });
    };
    for (const wrong of ["nobody-here", "x' OR '1'='1", ""]) assert.equal(admins("add", wrong).status, 1, wrong);
    for (const [action, count] of [["add", 1], ["remove", 0], ["add", 1]]) {
      const { status, stdout, stderr } = admins(action, " chris ");
      assert.equal(status, 0, stdout + stderr);
      assert.match(stdout, new RegExp(`Admins now: ${count}`));
      assert.ok(!/chris/i.test(stdout.replace(/::add-mask::.*/g, "") + stderr), "the log doesn't name the admin");
    }
    await pat.page.reload();
    await pat.heading("Hello, Pat");
    assert.equal(await pat.page.locator("text=Admin page").count(), 0);
    await chris.page.reload();
    await chris.page.click("text=Admin page");
    await chris.heading("Overview");
    assert.match((await chris.page.request.get(`${BASE}/admin/`)).headers()["content-security-policy"], /script-src 'self'/);
    ok("only an account added from the repository gets the admin page, and nobody else can see there is one");
  }
  {
    // With nothing in them yet, the tabs say what they are for.
    const { page } = chris;
    for (const [tab, text] of [["overview", "All caught up"], ["messages", "No messages yet"], ["accounts", "New accounts are open"], ["replies", "Ready-made replies"]]) {
      await page.goto(`${BASE}/admin/#${tab}`);
      await page.locator(".account", { hasText: text }).waitFor();
      await readable(page);
      await fitsPhone(page);
      await shot(page, `empty-${tab}-phone`, 390);
    }
    ok("the empty tabs explain themselves, and fit a phone");
  }
  {
    // One message from Pat, signed in, and one from someone without an account.
    const send = async (page, first, message) => {
      await page.goto(`${BASE}/contact/`);
      await page.fill("#first-name", first);
      await page.fill("#last-name", "Lee");
      await page.fill("#email", `${first.toLowerCase()}@example.com`);
      await page.fill("#message", message);
      await page.click("#contact-form [type=submit]");
      await page.locator("#contact-status", { hasText: "on its way" }).waitFor();
    };
    await send(pat.page, "Pat", "How did you test Flux?\n\nI'd like to try it too.");
    const stranger = await browser.newPage();
    await send(stranger, "Robin", "<b>Could you build a site for my bakery?</b>");
    await stranger.close();
    await pat.page.goto(`${BASE}/projects/`);
    await pat.page.locator("[data-save-project]").first().click();
    await pat.page.locator(".save-project [role=status]:not(:empty)").first().waitFor();

    const { page, heading, status } = chris;
    await page.goto(`${BASE}/admin/#replies`);
    await page.click("[data-action=starter-0]");
    await status("Reply saved");
    await page.goto(`${BASE}/admin/`);
    await page.locator(".admin-links li", { hasText: "Robin Lee" }).waitFor();
    assert.match(await page.textContent(".admin-tabs"), /Messages\s*2/);
    await page.locator(".admin-links li", { hasText: "Pat Lee" }).locator("a").click();
    await heading("Messages");
    const card = page.locator(".admin-card", { hasText: "Pat Lee" });
    assert.match(await card.textContent(), /signed in as Pat/);
    assert.ok(await page.locator(".admin-card", { hasText: "<b>Could you" }).isVisible(), "what visitors write is shown as text");
    await card.locator(".talk-reply summary").click();
    await card.locator("[data-reply]").selectOption({ label: "Thanks for writing" });
    assert.match(await card.locator("textarea").inputValue(), /^Hi Pat,/);
    await shot(page, "messages");
    await card.locator("text=Follow up later").click();
    await status("Marked to follow up");
    await page.locator(".admin-card", { hasText: "Robin" }).locator("text=Mark as answered").click();
    await status("Marked as answered");
    await page.click("[data-filter=later]");
    assert.equal(await page.locator(".admin-card:visible").count(), 1);
    await page.fill("[data-find]", "bakery");
    await page.locator("[data-nothing]", { hasText: "Nothing matches" }).waitFor();
    await page.click("[data-filter='']");
    assert.equal(await page.locator(".admin-card:visible").count(), 1);
    await page.fill("[data-find]", "");
    await readable(page);
    await fitsPhone(page);
    const download = page.waitForEvent("download");
    await page.click("[data-action=download]");
    assert.match(readFileSync(await (await download).path(), "utf8"), /"Follow up","Pat Lee","pat@example.com","Pat"/);
    ok("messages can be read, marked, found and downloaded");
  }
  {
    const { page, status } = chris;
    await page.goto(`${BASE}/admin/#messages`);
    const card = page.locator(".admin-card", { hasText: "Pat Lee" });
    // The reply started above is still there.
    assert.match(await card.locator("textarea").inputValue(), /^Hi Pat,/);
    await card.locator("textarea").fill("Hi Pat,\n\nwith a small cluster. <b>Try it</b>.");
    await page.click(".admin-tabs a[href='#overview']");
    await status("aren't saved");
    await page.click(".admin-tabs a[href='#overview']");
    await page.locator(".account h2", { hasText: "Overview" }).waitFor();
    await page.click(".admin-tabs a[href='#messages']");
    assert.match(await card.locator("textarea").inputValue(), /small cluster/);
    await card.locator(".talk-reply [type=submit]").click();
    await status("Sent to Pat Lee");
    const reply = await until("the reply", () => visitorEmails.find(({ subject }) => subject === "Your message to Chris Fickess"));
    assert.deepEqual(reply.to, ["pat@example.com"]);
    await card.locator(".talk-entry.is-mine", { hasText: "<b>Try it</b>" }).waitFor();
    assert.equal(await card.locator("textarea").inputValue(), "");

    // Pat answers from an email program, and Cloudflare hands the email to the Worker.
    const email = ["From: Pat <pat@example.com>", `To: ${reply.reply_to}`, "Subject: Re: Your message to Chris Fickess", "Message-ID: <1@mail.example>", "Content-Type: text/plain; charset=utf-8", "", "Thanks, that <i>worked</i>!", "", "On Mon, Dec 28, 2026 at 9:15 AM Chris Fickess wrote:", "> with a small cluster"].join("\r\n");
    const delivered = await fetch(`${BASE}/cdn-cgi/local/email?from=${encodeURIComponent("pat@example.com")}&to=${encodeURIComponent(reply.reply_to)}`, { method: "POST", body: email });
    assert.ok(delivered.ok, await delivered.text());
    await page.goto(`${BASE}/admin/`);
    await page.locator("[aria-labelledby=fresh-title] li", { hasText: "Thanks, that <i>worked</i>!" }).locator("a").click();
    await card.locator(".admin-status", { hasText: "New reply" }).waitFor();
    assert.equal(await card.locator(".talk-entry").count(), 2);
    await card.locator("summary", { hasText: "Show the quoted text" }).click();
    await card.locator("text=> with a small cluster").waitFor();
    await card.locator(".talk-reply summary").click();
    await readable(page);
    await fitsPhone(page);
    await shot(page, "conversation");
    await shot(page, "conversation-phone", 390);
    await card.locator("textarea").fill("Glad to hear it.");
    await card.locator(".talk-reply [type=submit]").click();
    await status("Sent to Pat Lee");
    const second = await until("the second reply", () => visitorEmails.find(({ text }) => text.startsWith("Glad to hear it.")));
    assert.match(second.text, /> Thanks, that <i>worked<\/i>![\s\S]*> with a small cluster[\s\S]*> How did you test Flux\?/);
    assert.equal(second.headers["In-Reply-To"], "<1@mail.example>");
    assert.equal(await card.locator(".talk-entry").count(), 3);
    assert.equal(await card.locator(".admin-status").textContent(), "Answered");
    ok("a reply is sent from the page, the answer shows up under the message, and the conversation goes on");

    // Pat reads the reply on the account page and answers it there.
    const mine = pat.page.locator(".account-talk").first();
    await pat.page.goto(`${BASE}/account/`);
    await pat.page.locator(".talk-notice a", { hasText: "You have a new reply" }).waitFor();
    assert.ok(!(await mine.locator("textarea").isVisible()));
    await pat.page.click(".talk-notice a");
    await mine.locator(".talk-entry", { hasText: "Glad to hear it" }).waitFor();
    await mine.locator("textarea").fill("Tuesday,\n<b>please</b>");
    await readable(pat.page);
    await fitsPhone(pat.page);
    await shot(pat.page, "account-conversation");
    await shot(pat.page, "account-conversation-phone", 390);
    await pat.page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await pat.page.waitForTimeout(300);
    assert.match(await mine.locator("textarea").inputValue(), /^Tuesday/, "coming back to the tab keeps what is typed");
    await mine.locator("[type=submit]").click();
    await pat.status("Sent.");
    await mine.locator(".talk-entry.is-mine", { hasText: "<b>please</b>" }).waitFor();
    assert.deepEqual([await mine.locator("textarea").inputValue(), await pat.page.locator(".talk-notice").count()], ["", 0]);
    // The link in the emails opens the conversation, and asks to sign in first if needed.
    await pat.page.goto("about:blank");
    await pat.page.goto(`${BASE}/account/#replies`);
    await mine.locator("textarea").waitFor();
    const elsewhere = await browser.newContext();
    const signedOut = await elsewhere.newPage();
    await signedOut.goto(`${BASE}/account/#replies`);
    await signedOut.locator(".account h2", { hasText: "Sign in" }).waitFor();
    await elsewhere.close();
    await page.reload();
    await card.locator(".talk-entry", { hasText: "Tuesday" }).waitFor();
    assert.equal(await card.locator(".talk-entry").count(), 4);
    await card.locator("text=Mark as answered").click();
    await status("Marked as answered");
    ok("the visitor reads the reply in their account and answers it there");
  }
  {
    const { page, heading, status } = chris;
    await page.goto(`${BASE}/admin/#overview`);
    await heading("Overview");
    assert.match(await page.textContent("[aria-labelledby=popular-title]"), /1 person/);
    await page.locator("[aria-labelledby=latest-title] li", { hasText: "Replied to Pat Lee" }).first().waitFor();
    await shot(page, "overview");
    await shot(page, "overview-phone", 390);
    for (const theme of ["dark", "light"]) {
      for (const { key } of PRESETS) {
        await page.evaluate(([theme, preset]) => Object.assign(document.documentElement.dataset, { theme, preset }), [theme, key]);
        await readable(page);
      }
    }
    await page.reload();
    // Typing that isn't saved holds a link back once.
    await page.click(".admin-tabs a[href='#replies']");
    await heading("Saved replies");
    await page.fill("[data-form=new-reply] [name=name]", "Mine");
    await page.click(".admin-tabs a[href='#activity']");
    await status("aren't saved");
    await page.click(".admin-tabs a[href='#activity']");
    await heading("Activity");
    await page.locator(".admin-log li", { hasText: "Marked to follow up: the message from Pat Lee" }).waitFor();
    await page.locator(".admin-log li", { hasText: "An admin was added on GitHub" }).first().waitFor();
    await readable(page);
    await fitsPhone(page);
    await shot(page, "activity");
    ok("the overview and activity show what happened, readable in every color theme");
  }
  {
    const { page, heading, status } = chris;
    await page.click(".admin-tabs a[href='#accounts']");
    await heading("Accounts");
    await page.click("[data-action=sign-ups]");
    await status("New accounts are paused");
    const stranger = await browser.newPage();
    await stranger.goto(`${BASE}/account/#sign-up`);
    await stranger.locator("h2", { hasText: "New accounts are paused" }).waitFor();
    await stranger.close();
    await page.click("[data-action=sign-ups]");
    await status("Sign-up is open again");
    await readable(page);
    await fitsPhone(page);
    await shot(page, "accounts");
    const card = page.locator(".admin-person", { hasText: "pat@example.com" });
    await card.locator("summary").click();
    await card.locator("[type=submit]").click();
    await status("Tick this box first");
    await card.locator("[type=checkbox]").check();
    await card.locator("[type=submit]").click();
    await status("Pat is deleted");
    await page.click(".admin-tabs a[href='#messages']");
    await page.locator(".admin-card", { hasText: "Robin" }).waitFor();
    assert.equal(await page.locator(".admin-card").count(), 1);
    await pat.page.goto(`${BASE}/account/`);
    await pat.heading("Welcome");
    ok("new accounts can be paused, and an account deleted together with its messages");
  }
  {
    // Signed out in another tab: the open page says so, and the address is gone.
    const { page, heading } = chris;
    await page.request.post(`${BASE}/api/account/sign-out`, { headers: { origin: BASE }, data: {} });
    await page.click(".admin-tabs a[href='#overview']");
    await heading("You're signed out");
    assert.equal((await page.request.get(`${BASE}/admin/`)).status(), 404);
    ok("signing out closes the page");
  }
  await chris.close();
  await pat.close();
} finally { await browser.close(); server.kill(); }
console.log("admin checks passed");
process.exit(0);
