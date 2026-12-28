// The admin page's list of what admins changed.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";
import { dayOf } from "./admin-data.js";
import { emptyState, filterBar, icon, watchList } from "./parts.js";

const DONE = {
  "message-new": "Marked as new: the message from", "message-later": "Marked to follow up: the message from", "message-answered": "Marked as answered: the message from", "message-replied": "Replied to", "message-deleted": "Deleted a message",
  "account-deleted": "Deleted an account", "signups-paused": "Paused new accounts", "signups-opened": "Opened sign-up again",
  "reply-saved": "Saved a reply", "reply-deleted": "Deleted a saved reply", "list-downloaded": "Downloaded a spreadsheet",
  "admin-added": "An admin was added on GitHub", "admin-removed": "An admin was removed on GitHub",
};
// The first word of an action, and the tab it belongs to.
const AREAS = { message: "messages", reply: "replies" };
const areaOf = ({ action }) => AREAS[action.split("-")[0]] ?? "accounts";

export const whoDid = ({ who, action }) => who ?? (action.startsWith("admin-") ? "GitHub" : "A deleted account");

export function whatWasDone({ action, title }) {
  const words = DONE[action] ?? action;
  if (!action.startsWith("message-") || action === "message-deleted") return words;
  return title ? `${words} ${title}` : `${words} someone (deleted since)`;
}

export async function showActivity(page, options) {
  const { activity } = await callAccount("/admin/activity");
  const date = ({ createdAt }) => new Date(createdAt * 1000);
  const byDay = Map.groupBy(activity, (entry) => dayOf(date(entry)));
  page.showTab("activity", html`
    <h2 class="admin-title" tabindex="-1">Activity</h2>
    <p class="account-hint">What admins changed, newest first. It is kept for 12 months, and the newest 300 show here.</p>
    ${activity.length ? "" : emptyState({ icon: "activity", title: "Nothing has changed yet", text: "Every change an admin makes is listed here, with who did it and when." })}
    ${filterBar([["messages", "Messages"], ["accounts", "Accounts and admins"], ["replies", "Replies"]], activity.map(areaOf))}
    ${[...byDay].map(([day, entries]) => html`
      <section class="admin-day" data-kind-group>
        <h3>${day === dayOf() ? "Today" : date(entries[0]).toLocaleDateString("en-US", { dateStyle: "full" })}</h3>
        <ul class="admin-log">${entries.map((entry) => html`<li data-kind="${areaOf(entry)}">${icon(areaOf(entry))}<div><p>${whatWasDone(entry)}</p><p class="security-when">${whoDid(entry)}, ${date(entry).toLocaleTimeString("en-US", { timeStyle: "short" })}</p></div></li>`)}</ul>
      </section>`)}
  `, options);
  watchList(page.view);
}
