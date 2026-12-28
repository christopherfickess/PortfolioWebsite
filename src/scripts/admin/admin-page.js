import { callAccount } from "../account/account-api.js";
import { AccountView } from "../account/account-view.js";
import { html } from "../account/core.js";
import { showActivity } from "./activity.js";
import { dayOf, spreadsheet } from "./admin-data.js";
import { showMessages } from "./messages.js";
import { showOverview } from "./overview.js";
import { icon } from "./parts.js";
import { showPeople } from "./people.js";
import { showReplies } from "./replies.js";

const TABS = [
  ["overview", "Overview", showOverview],
  ["messages", "Messages", showMessages],
  ["accounts", "Accounts", showPeople],
  ["replies", "Replies", showReplies],
  ["activity", "Activity", showActivity],
];

// <pf-admin>
// The admins' page. Each view has a file of its own, and the address says which one shows, after the #.
// The server checks who is asking every time (worker/admin/access.js), so nothing here has to be secret.
export class AdminPage extends AccountView {
  static tag = "pf-admin";

  afterRender() {
    super.afterRender();
    window.addEventListener("hashchange", () => this.load().catch((error) => this.say(error.message)));
    // Typing that isn't saved: the browser asks before the page closes, and a link inside it needs a second press.
    this.addEventListener("input", ({ target }) => (this.unsaved ||= Boolean(target.closest("[data-keep]"))));
    window.addEventListener("beforeunload", (event) => this.unsaved && event.preventDefault());
    this.addEventListener("click", (event) => {
      if (!this.unsaved || !event.target.closest('a[href^="#"]')) return;
      event.preventDefault();
      this.unsaved = false;
      this.say("You have changes that aren't saved. Save them first, or press the link again to leave without them.");
    });
  }

  // Shows a view with the menu above it.
  showTab(tab, view, options) {
    this.unsaved = false;
    const waiting = { messages: this.data.messages.filter(({ status, waiting }) => status === "new" || waiting).length };
    this.show(html`
      <nav class="admin-tabs" aria-label="Admin">
        ${TABS.map(([name, label]) => html`<a href="#${name}"${name === tab ? html` aria-current="page"` : ""}>${icon(name)}<span>${label}</span>${waiting[name] ? html`<span class="admin-count">${waiting[name]}<span class="visually-hidden"> new</span></span>` : ""}</a>`)}
      </nav>
      ${view}
    `, options);
  }

  // Loads a view again after a change, and says what was done.
  async go(hash, message) {
    this.unsaved = false;
    history.replaceState(null, "", hash);
    await this.load();
    this.say(message);
  }

  async load(options) {
    try {
      this.data = await callAccount("/admin");
    } catch (error) {
      if (error.message !== "Not found.") throw error;
      return this.showClosed("signed-out");
    }
    if (this.data.state !== "ok") return this.showClosed(this.data.state);
    const [, name, value] = window.location.hash.match(/^#([a-z]+)(?:=(\d+))?$/) || [];
    const [, , showView] = TABS.find(([tab]) => tab === name) ?? TABS[0];
    return showView(this, options, value);
  }

  // Only an admin gets this page at all (worker/admin/access.js), so these are the two ways it can still be closed.
  showClosed(state) {
    this.unsaved = false;
    const noSecondStep = state === "needs-two-steps";
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="closed-title">
        <h2 id="closed-title" tabindex="-1">${noSecondStep ? "One more step" : "You're signed out"}</h2>
        <p>${noSecondStep ? "This page shows other people's details, so a password alone doesn't open it. Set up the authenticator app in your security settings, and then come back." : "Sign in again to go on."}</p>
        <a class="btn btn-primary" href="${noSecondStep ? "/account/security/" : "/account/#sign-in"}">${noSecondStep ? "Open security settings" : "Go to sign in"}</a>
      </section>
    `, { focus: false });
  }

  // For a button that downloads a list. It is noted under Activity, because the file holds people's details.
  onDownload(name, columns, rows) {
    this.onClick("download", async () => {
      await callAccount("/admin/exported", {});
      this.save(`portfolio-${name}-${dayOf()}.csv`, "text/csv", spreadsheet(columns, rows));
      this.say("Downloaded. It holds people's details, so delete it when you're done.");
    });
  }
}
