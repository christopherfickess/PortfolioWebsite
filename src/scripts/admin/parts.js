// Small pieces the admin page's views share: icons, empty states, numbers, filters and searching.
import { html } from "../account/core.js";
import { initials, matches } from "./admin-data.js";

// Drawn as lines in a 24 by 24 box.
const ICONS = {
  overview: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9",
  messages: "M4 6h16v12H4zM4 7l8 6 8-6",
  accounts: "M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zM3 19a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M17.5 13.5A6 6 0 0 1 21 19",
  replies: "M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12.5h5",
  activity: "M12 20a8 8 0 1 0-8-8M4 7v5h5M12 8v4.5l3 2",
  done: "M5 12.5 10 17l9-10",
};
export const icon = (name) => html`<svg class="admin-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}" /></svg>`;

// For a view with nothing in it yet: what will be here, and what to do first.
export const emptyState = ({ icon: name, title, text, actions = "" }) => html`
  <section class="portal-panel admin-empty">
    ${icon(name)}
    <h3>${title}</h3>
    <p>${text}</p>
    ${actions ? html`<div class="account-actions">${actions}</div>` : ""}
  </section>`;

export const badge = (name) => html`<span class="admin-badge" aria-hidden="true">${initials(name)}</span>`;

// numbers is [count, label, hash] for each tile.
export const tiles = (numbers) => html`<ul class="admin-tiles">${numbers.map(([count, label, hash]) => html`<li><a href="${hash}"><strong>${count}</strong> ${label}</a></li>`)}</ul>`;

export const findField = (label) => html`<label class="field admin-search"><span>${label}</span><input type="search" data-find autocomplete="off" /></label>`;

// Buttons that narrow down a list. kinds is [name, label] pairs. A kind nobody has is left out, and so is the whole
// row when there is nothing to choose between. Every item in the list says what it is with data-kind.
export function filterBar(kinds, itemKinds) {
  const present = kinds.map(([name, label]) => [name, label, itemKinds.filter((kind) => kind === name).length]).filter(([, , count]) => count);
  if (present.length < 2) return "";
  const button = (name, label, count) => html`<button type="button" class="admin-filter" data-filter="${name}" aria-pressed="${name === "" ? "true" : "false"}">${label} <span>${count}</span></button>`;
  return html`<div class="admin-filters" role="group" aria-label="Show">${button("", "All", itemKinds.length)}${present.map((kind) => button(...kind))}</div>`;
}

// Makes the buttons and the search field work together. Items say what can be found in them with data-text.
export function watchList(root) {
  const field = root.querySelector("[data-find]");
  const nothing = root.querySelector("[data-nothing]");
  let kind = "";
  const update = () => {
    const items = [...root.querySelectorAll("[data-kind]")];
    for (const item of items) item.hidden = (kind !== "" && item.dataset.kind !== kind) || !matches(field?.value ?? "", item.dataset.text ?? "");
    // A heading over nothing goes too.
    for (const group of root.querySelectorAll("[data-kind-group]")) group.hidden = !group.querySelector("[data-kind]:not([hidden])");
    if (nothing) nothing.textContent = items.some((item) => !item.hidden) ? "" : "Nothing matches.";
  };
  field?.addEventListener("input", update);
  root.querySelector(".admin-filters")?.addEventListener("click", ({ target }) => {
    const chosen = target.closest("[data-filter]");
    if (!chosen) return;
    kind = chosen.dataset.filter;
    for (const button of root.querySelectorAll("[data-filter]")) button.setAttribute("aria-pressed", String(button === chosen));
    update();
  });
}
