// The admin page's visitor accounts, and the switch that pauses new ones.
import { callAccount } from "../account/account-api.js";
import { callAccountVerified } from "../account/confirm-identity.js";
import { html } from "../account/core.js";
import { ago, counted, projectTitle } from "./admin-data.js";
import { badge, filterBar, findField, watchList } from "./parts.js";

const MOST = 500; // as many as the server sends (worker/admin/people.js)
const KINDS = [["admin", "Admins"], ["confirmed", "Email confirmed"], ["waiting", "Not confirmed"]];
const kindOf = ({ admin, confirmed }) => (admin ? "admin" : confirmed ? "confirmed" : "waiting");

function personCard(person, index) {
  const { name, fullName, email, confirmed, createdAt, seenAt, projects, messages, admin } = person;
  return html`
    <li class="portal-panel admin-card admin-person" data-kind="${kindOf(person)}" data-text="${name} ${fullName} ${email}">
      ${badge(fullName || name)}
      <div>
        <div class="admin-card-head">
          <h3>${name}</h3>
          ${admin ? html`<span class="admin-status">Admin</span>` : ""}
        </div>
        <p class="security-when">${[fullName, email ? `${email}${confirmed ? "" : " (not confirmed)"}` : "No email address"].filter(Boolean).join(" · ")}</p>
        <p>Joined ${ago(createdAt)}. ${seenAt ? `Last here ${ago(seenAt)}.` : "Not signed in anywhere right now."}</p>
        <p>${counted(messages, "message")}. ${projects.length ? `Saved ${projects.map(projectTitle).join(", ")}.` : "No saved projects."}</p>
        ${admin ? "" : html`
          <details>
            <summary>Delete<span class="visually-hidden"> the account ${name}</span></summary>
            <form data-form="delete-${index}">
              <p>This deletes the account with its saved projects, and the site's copies of messages sent from it. It can't be undone here, and nobody is told.</p>
              <label class="account-check"><input type="checkbox" required /><span>I want to delete ${name}</span></label>
              <button class="btn btn-small btn-danger" type="submit">Delete account</button>
            </form>
          </details>`}
      </div>
    </li>`;
}

export function showPeople(page, options) {
  const { people, counts, paused } = page.data;
  page.showTab("accounts", html`
    <h2 class="admin-title" tabindex="-1">Accounts</h2>
    <p class="account-hint">${counted(counts.everyone, "account")} on this site, newest first. People's notes, phone numbers and home cities stay private, so they aren't shown.</p>
    <section class="portal-panel admin-wide" aria-labelledby="sign-ups-title">
      <h3 id="sign-ups-title">New accounts are ${paused ? "paused" : "open"}</h3>
      <p>${paused ? "Nobody can sign up right now. People who have an account can still sign in." : "Anyone can sign up. Pause this if bots or strangers fill the list. It works at once."}</p>
      <button class="btn btn-small ${paused ? "btn-primary" : "btn-ghost"}" type="button" data-action="sign-ups">${paused ? "Open sign-up again" : "Pause new accounts"}</button>
    </section>
    ${findField("Find by name or email")}
    ${filterBar(KINDS, people.map(kindOf))}
    <p class="account-hint" role="status" data-nothing></p>
    <ul class="admin-list">${people.map(personCard)}</ul>
    <div class="admin-foot">
      <button class="btn btn-small btn-ghost" type="button" data-action="download">Download as a spreadsheet</button>
      ${counts.everyone > MOST ? html`<p class="account-hint">Only the newest ${MOST} are shown here and in the file.</p>` : ""}
      <p class="account-hint">Admins are added and removed on GitHub, with the Admins workflow.</p>
    </div>
  `, options);
  watchList(page.view);
  page.onClick("sign-ups", async () => {
    await callAccount("/admin/sign-ups", { paused: !paused });
    await page.go("#accounts", paused ? "Sign-up is open again." : "New accounts are paused.");
  });
  const day = (seconds) => new Date(seconds * 1000).toISOString().slice(0, 10);
  page.onDownload("accounts", { name: "Username", fullName: "Full name", email: "Email", confirmed: "Email confirmed", joined: "Joined", saved: "Saved projects", messages: "Messages" }, people.map((person) => ({ ...person, confirmed: person.confirmed ? "Yes" : "No", joined: day(person.createdAt), saved: person.projects.map(projectTitle).join(", ") })));
  people.forEach(({ id, name, admin }, index) => {
    if (admin) return;
    page.onSubmit(`delete-${index}`, async () => {
      await callAccountVerified("/admin/people/delete", { id });
      await page.go("#accounts", `${name} is deleted.`);
    });
  });
}
