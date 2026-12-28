// The admin page's saved replies, which fill in an answer to a message.
import { callAccount } from "../account/account-api.js";
import { html } from "../account/core.js";

// To start from. Nothing is saved until one is added.
const STARTERS = [
  { name: "Thanks for writing", text: "Hi {name},\n\nThank you for your message. I'll have a proper look and get back to you in the next few days." },
  { name: "About a job", text: "Hi {name},\n\nThank you for thinking of me. Could you tell me more about the role, the team, and where it is based? My resume is on my site." },
  { name: "About a website", text: "Hi {name},\n\nThank you for your interest. What should the site do for you, do you have one already, and when would you like it to be ready?" },
  { name: "Suggest a call", text: "Hi {name},\n\nThis is easier to talk through. Which days and times suit you for a short call, and in which time zone?" },
  { name: "Not right now", text: "Hi {name},\n\nThank you for asking. I can't take this on right now, but I appreciate that you wrote, and I wish you good luck with it." },
];

const fields = ({ name, text }) => html`
  <label class="field"><span>Name</span><input name="name" value="${name}" required maxlength="100" autocomplete="off" placeholder="Thanks for writing" /></label>
  <label class="field"><span>Text</span><textarea name="text" rows="6" required maxlength="1000" placeholder="Hi {name}, thank you for your message.">${text}</textarea></label>`;

export function showReplies(page, options) {
  const { replies } = page.data;
  const starters = STARTERS.filter(({ name }) => !replies.some((reply) => reply.name === name));
  page.showTab("replies", html`
    <h2 class="admin-title" tabindex="-1">Saved replies</h2>
    <p class="account-hint">Pick one when you answer a message, and it is filled in for you. {name} becomes their first name, and you can change the text before you send it.</p>
    ${replies.length ? html`
      <ul class="admin-list">
        ${replies.map((reply, index) => html`
          <li class="portal-panel admin-card">
            <h3>${reply.name}</h3>
            <p class="saved-notes">${reply.text}</p>
            <details>
              <summary>Change<span class="visually-hidden"> ${reply.name}</span></summary>
              <form data-form="reply-${index}" data-keep>
                ${fields(reply)}
                <div class="account-actions">
                  <button class="btn btn-primary btn-small" type="submit">Save<span class="visually-hidden"> ${reply.name}</span></button>
                  <button class="btn btn-small btn-ghost" type="button" data-action="delete-reply-${index}">Delete<span class="visually-hidden"> ${reply.name}</span></button>
                </div>
              </form>
            </details>
          </li>`)}
      </ul>` : ""}
    ${starters.length ? html`
      <section class="portal-panel admin-wide" aria-labelledby="starters-title">
        <h3 id="starters-title">Ready-made replies</h3>
        <p>Add the ones you like, and then change the words to sound like you.</p>
        <ul class="admin-starters">${starters.map(({ name, text }, index) => html`<li><h4>${name}</h4><p class="saved-notes">${text}</p><button class="btn btn-small btn-ghost" type="button" data-action="starter-${index}">Add<span class="visually-hidden"> ${name}</span></button></li>`)}</ul>
      </section>` : ""}
    <section class="portal-panel admin-wide" aria-labelledby="new-reply">
      <h3 id="new-reply">Write your own</h3>
      <form data-form="new-reply" data-keep>
        ${fields({ name: "", text: "" })}
        <button class="btn btn-primary btn-small" type="submit">Add reply</button>
      </form>
    </section>
  `, options);
  const save = async (reply) => {
    await callAccount("/admin/replies/save", reply);
    await page.go("#replies", "Reply saved.");
  };
  page.onSubmit("new-reply", ({ name, text }) => save({ name: name.value, text: text.value }));
  starters.forEach((starter, index) => page.onClick(`starter-${index}`, () => save(starter)));
  replies.forEach(({ id }, index) => {
    page.onSubmit(`reply-${index}`, ({ name, text }) => save({ id, name: name.value, text: text.value }));
    page.onClick(`delete-reply-${index}`, async () => {
      await callAccount("/admin/replies/delete", { id });
      await page.go("#replies", "Reply deleted.");
    });
  });
}
