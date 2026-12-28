// The admin page's messages from the contact form.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { ago, fillReply, mailLink } from "./admin-data.js";
import { emptyState, filterBar, findField, watchList } from "./parts.js";

const MOST = 500; // as many as the server sends (worker/admin/messages.js)
const STATUS = { new: "New", later: "Follow up", answered: "Answered" };
const MOVES = {
  answered: ["Mark as answered", "Marked as answered. It is at the end of the list."],
  later: ["Follow up later", "Marked to follow up."],
  new: ["Mark as new", "Marked as new."],
};

function messageCard({ id, account, name, email, message, status, createdAt }, index, replies) {
  const about = html`<span class="visually-hidden"> for the message from ${name}</span>`;
  return html`
    <li class="portal-panel admin-card" id="message-${id}" tabindex="-1" data-message="${index}" data-kind="${status}" data-text="${name} ${email} ${account} ${message}">
      <div class="admin-card-head">
        <h3>${name}</h3>
        <span class="admin-status${status === "new" ? " is-new" : ""}">${STATUS[status]}</span>
      </div>
      <p class="security-when">Sent ${ago(createdAt)} from ${email}${account ? `, signed in as ${account}` : ""}</p>
      <p class="saved-notes">${message || "(no message)"}</p>
      ${replies.length ? html`
        <label class="field"><span>Start from a saved reply${about}</span>
          <select data-reply><option value="">None</option>${replies.map((reply, number) => html`<option value="${number}">${reply.name}</option>`)}</select>
        </label>` : ""}
      <div class="account-actions">
        <a class="btn btn-primary btn-small" data-mail href="${mailLink(email)}">Reply by email<span class="visually-hidden"> to ${name}</span></a>
        ${Object.keys(MOVES).filter((move) => move !== status && (move !== "new" || status === "answered")).map((move) => html`<button class="btn btn-small btn-ghost" type="button" data-action="${move}-${index}">${MOVES[move][0]}${about}</button>`)}
      </div>
      <details>
        <summary>Delete<span class="visually-hidden"> the message from ${name}</span></summary>
        <form data-form="delete-${index}">
          <p>This removes the message from the site for good. The email stays in your inbox.</p>
          <button class="btn btn-small btn-danger" type="submit">Delete message</button>
        </form>
      </details>
    </li>`;
}

// chosen is the id of the message to go to, if there is one.
export function showMessages(page, options, chosen) {
  const { messages, replies } = page.data;
  page.showTab("messages", html`
    <h2 class="admin-title" tabindex="-1">Messages</h2>
    <p class="account-hint">Everything sent with the contact form, newest first. You also get each one by email. They are deleted here after 12 months.</p>
    ${messages.length ? html`
      ${findField("Find by name, email or words")}
      ${filterBar(Object.entries(STATUS), messages.map(({ status }) => status))}
      <p class="account-hint" role="status" data-nothing></p>
      <ul class="admin-list">${messages.map((message, index) => messageCard(message, index, replies))}</ul>
      <div class="admin-foot">
        <button class="btn btn-small btn-ghost" type="button" data-action="download">Download as a spreadsheet</button>
        ${messages.length >= MOST ? html`<p class="account-hint">Only the newest ${MOST} are shown here and in the file.</p>` : ""}
      </div>` : emptyState({
        icon: "messages",
        title: "No messages yet",
        text: "When someone fills in the contact form, you get an email and the message shows up here. You can answer it, or mark it to follow up later. Messages from before this page was added are only in your email.",
        actions: html`<a class="btn btn-primary btn-small" href="/contact/">See the contact form</a><a class="btn btn-small btn-ghost" href="#replies">Prepare your answers</a>`,
      })}
  `, options);
  watchList(page.view);
  page.onDownload("messages", { sent: "Sent", status: "Status", name: "Name", email: "Email", account: "Account", message: "Message" }, messages.map((message) => ({ ...message, status: STATUS[message.status], sent: new Date(message.createdAt * 1000).toISOString().slice(0, 10) })));
  messages.forEach(({ id, name, email }, index) => {
    const card = page.view.querySelector(`[data-message="${index}"]`);
    card.querySelector("[data-reply]")?.addEventListener("change", ({ target }) => {
      card.querySelector("[data-mail]").href = mailLink(email, target.value && fillReply(replies[target.value].text, name));
    });
    for (const [status, [, done]] of Object.entries(MOVES)) {
      page.onClick(`${status}-${index}`, async () => {
        await callAccount("/admin/messages/mark", { id, status });
        await page.go("#messages", done);
      });
    }
    page.onSubmit(`delete-${index}`, async () => {
      await callAccount("/admin/messages/delete", { id });
      await page.go("#messages", "Message deleted.");
    });
  });
  const target = chosen && page.view.querySelector(`#message-${chosen}`);
  if (target) target.focus();
}
