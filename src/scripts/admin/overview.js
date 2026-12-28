// The admin page's first screen: what needs an answer, and what is new.
import { html } from "../account/core.js";
import { whatWasDone, whoDid } from "./activity.js";
import { ago, counted, projectTitle } from "./admin-data.js";
import { icon, tiles } from "./parts.js";

// What makes the page useful, until it has been done once.
const firstSteps = ({ messages, replies }) => [
  [messages.length, "Get your first message", "Send yourself one with the contact form to see how it looks.", "/contact/"],
  [replies.length, "Add a saved reply", "Ready-made ones are a tap away.", "#replies"],
  [messages.some(({ status }) => status === "answered"), "Answer a message", "It then moves to the end of the list.", "#messages"],
];

const short = (text) => (text.length > 120 ? `${text.slice(0, 120).trimEnd()}\u2026` : text);
const messageList = (messages) => html`<ul class="admin-links">${messages.map(({ id, name, message, createdAt, waiting, conversation }) => {
  const latest = waiting ? conversation.findLast(({ fromVisitor }) => fromVisitor) : null;
  return html`<li><a href="#messages=${id}">${name}</a><span>${latest ? "replied " : ""}${ago((latest ?? { createdAt }).createdAt)}</span><p>${short((latest?.text ?? message) || "(no message)")}</p></li>`;
})}</ul>`;

export function showOverview(page, options) {
  const { data } = page;
  const { messages, people, counts, popular, paused, latest } = data;
  const fresh = messages.filter(({ status, waiting }) => status === "new" || waiting);
  const later = messages.filter(({ status, waiting }) => status === "later" && !waiting);
  const steps = firstSteps(data);
  const saves = popular.reduce((sum, { count }) => sum + count, 0);
  page.showTab("overview", html`
    <h2 class="admin-title" tabindex="-1">Overview</h2>
    <p class="account-hint">${new Date().toLocaleDateString("en-US", { dateStyle: "full" })}</p>
    ${tiles([
      [fresh.length, `new ${fresh.length === 1 ? "message" : "messages"}`, "#messages"],
      [later.length, "to follow up", "#messages"],
      [counts.everyone, counts.everyone === 1 ? "account" : "accounts", "#accounts"],
      [counts.recent, "joined in the last 30 days", "#accounts"],
    ])}
    <div class="admin-groups">
      ${fresh.length ? html`
        <section class="portal-panel" aria-labelledby="fresh-title">
          <h3 id="fresh-title">New messages</h3>
          ${messageList(fresh.slice(0, 5))}
          ${fresh.length > 5 ? html`<p><a href="#messages">All ${fresh.length} new messages</a></p>` : ""}
        </section>` : html`
        <section class="portal-panel admin-calm">${icon("done")}<div><h3>All caught up</h3><p>New messages from the contact form show up here.</p></div></section>`}
      ${later.length ? html`
        <section class="portal-panel" aria-labelledby="later-title">
          <h3 id="later-title">To follow up</h3>
          ${messageList(later.slice(0, 5))}
          ${later.length > 5 ? html`<p><a href="#messages">All ${later.length} to follow up</a></p>` : ""}
        </section>` : ""}
      ${steps.every(([done]) => done) ? "" : html`
        <section class="portal-panel" aria-labelledby="steps-title">
          <h3 id="steps-title">First steps <span class="admin-count">${steps.filter(([done]) => done).length} of ${steps.length}</span></h3>
          <ul class="admin-steps">${steps.map(([done, title, text, href]) => html`<li class="${done ? "is-done" : ""}"><span class="admin-step-mark">${done ? icon("done") : ""}</span><div>${done ? html`<span>${title}<span class="visually-hidden">, done</span></span>` : html`<a href="${href}">${title}</a><p>${text}</p>`}</div></li>`)}</ul>
        </section>`}
      <section class="portal-panel" aria-labelledby="newest-title">
        <h3 id="newest-title">Newest accounts</h3>
        ${paused ? html`<p>New accounts are paused.</p>` : ""}
        <ul class="admin-links">${people.slice(0, 5).map(({ name, createdAt }) => html`<li><a href="#accounts">${name}</a><span>joined ${ago(createdAt)}</span></li>`)}</ul>
      </section>
      <section class="portal-panel" aria-labelledby="popular-title">
        <h3 id="popular-title">Most saved projects</h3>
        ${popular.length
          ? html`<ul class="admin-bars">${popular.map(({ project, count }) => html`<li><span>${projectTitle(project)}</span><span>${counted(count, "person", "people")}</span><progress value="${count}" max="${saves}" aria-label="Share of all saves for ${projectTitle(project)}"></progress></li>`)}</ul>`
          : html`<p>When people save projects to their account, this shows which ones they like.</p>`}
      </section>
      ${latest.length ? html`
        <section class="portal-panel" aria-labelledby="latest-title">
          <h3 id="latest-title">Latest changes</h3>
          <ul class="admin-links">${latest.map((entry) => html`<li><span class="admin-what">${whatWasDone(entry)}</span><span>${whoDid(entry)}, ${ago(entry.createdAt)}</span></li>`)}</ul>
          <p><a href="#activity">All activity</a></p>
        </section>` : ""}
      <section class="portal-panel" aria-labelledby="site-title">
        <h3 id="site-title">The site itself</h3>
        <p>Uptime, requests and errors are on <a href="/observability/">the Observability page</a>.</p>
      </section>
    </div>
  `, options);
}
