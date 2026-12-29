import { savableProjects } from "../../data/savable-projects.js";
import { html } from "./core.js";
import { callAccount } from "./account-api.js";
import { setAccountHint } from "./account-hint.js";
import { startBotCheck } from "./bot-check.js";
import { callAccountVerified } from "./confirm-identity.js";
import { checkFields } from "./field-errors.js";
import { createPasskey, passkeysWork, usePasskey } from "./passkeys.js";
import { passwordBox } from "./password-box.js";
import { emailField, optionalFields, typedProfile } from "./profile-fields.js";
import { squarePhoto } from "./profile-photo.js";
import { signOut } from "./sign-out.js";
import { accountTalk, isWriting, newReplies, openReplies, watchAccountTalk } from "./account-conversation.js";
import { AccountView } from "./account-view.js";
import { personIcon, profilePhoto } from "./person-icon.js";

const day = (seconds) => new Date(seconds * 1000).toLocaleDateString("en-US", { dateStyle: "long" });

// <pf-account>
// Signing up, signing in, and the account itself. Which of those shows depends
// on what the server says, so nothing here is private until it answers. The
// menu links straight to a form with #sign-up or #sign-in, and reset emails
// link here with #reset= and a one-time token. Emails
// with a reply link here with #replies. Signing out ends at #signed-out.
export class AccountPage extends AccountView {
  static tag = "pf-account";

  afterRender() {
    this.takeResetLink();
    super.afterRender();
    window.addEventListener("hashchange", () => {
      if (this.takeResetLink() || window.location.hash === "#signed-out") this.load().catch((error) => this.say(error.message));
      else if (this.signedOut) {
        this.wantsReplies ||= window.location.hash === "#replies";
        this.showSignedOut();
      }
      else if (this.account && window.location.hash === "#replies") this.goToReplies();
    });
    // Coming back to this tab picks up what was changed on another device.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && this.account && !this.isEditing()) this.sync().catch(() => {});
    });
  }

  // Moves the token out of the address, where the browser's history would keep it.
  takeResetLink() {
    const [, token] = window.location.hash.match(/^#reset=([\w-]+)$/) || [];
    if (!token) return false;
    this.resetToken = token;
    history.replaceState(null, "", window.location.pathname);
    return true;
  }

  async load(options) {
    if (this.resetToken) return this.showReset();
    const account = await callAccount();
    this.signedOut = !account.signedIn;
    if (window.location.hash === "#replies") this.wantsReplies = true; // also after signing in
    this.botCheckKey = account.botCheck;
    this.paused = account.paused;
    setAccountHint(account.signedIn ? { photo: account.photo } : null);
    if (account.signedIn) {
      // Drop #sign-in from the address, or signing out would open that form again.
      history.replaceState(null, "", window.location.pathname);
      this.showAccount(account, options);
      if (this.wantsReplies) this.goToReplies();
    } else {
      this.showSignedOut();
    }
  }

  goToReplies() {
    this.wantsReplies = false;
    history.replaceState(null, "", window.location.pathname);
    openReplies(this, this.account.messages);
  }

  // Shows the account again, but only if something is different.
  async sync() {
    const account = await callAccount();
    if (this.account && !this.isEditing() && JSON.stringify(account) !== JSON.stringify(this.account)) await this.load({ focus: false });
  }

  // An open note or half a PIN is typing that isn't saved yet.
  isEditing() {
    return Boolean(this.view.querySelector("details[open]:not(.account-talk, .account-talk *)") || isWriting(this.view) || this.view.querySelector("[data-form=email-pin]")?.elements.code.value);
  }

  showSignedOut() {
    this.account = null;
    if (window.location.hash === "#sign-up") this.showSignUp();
    else if (window.location.hash === "#sign-in" || this.wantsReplies) this.showSignIn();
    else this.showStart();
    if (window.location.hash === "#signed-out") {
      history.replaceState(null, "", window.location.pathname);
      this.say("You're signed out.");
    }
  }

  showStart() {
    this.show(
      html`
        <section class="portal-panel account-start" aria-labelledby="start-title">
          <span class="account-picture">${personIcon}</span>
          <h2 id="start-title" tabindex="-1">Welcome</h2>
          <p>Save projects and the messages you send me, and see them on any device.</p>
          <a class="btn btn-primary" href="#sign-in">Sign in</a>
          <a class="btn btn-ghost" href="#sign-up">Create account</a>
        </section>
      `,
      { focus: false }
    );
  }

  showSignIn() {
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="sign-in-title">
        <h2 id="sign-in-title" tabindex="-1">Sign in</h2>
        <form data-form="sign-in">
          <label class="field"><span>Username or email</span><input name="username" required maxlength="254" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
          <div class="password-field">
            ${passwordBox()}
          </div>
          <button class="btn btn-primary" type="submit">Sign in</button>
        </form>
        <p class="account-or"><span>or</span></p>
        <button class="btn btn-ghost" type="button" data-action="passkey">Use a passkey</button>
        <details>
          <summary>Forgot your password, or lost your device?</summary>
          <form data-form="forgot">
            <label class="field"><span>Your username or email</span><input name="login" required maxlength="254" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
            <button class="btn btn-primary btn-small" type="submit">Email me a reset link</button>
          </form>
          <p class="account-or"><span>or</span></p>
          <form data-form="recover">
            <label class="field"><span>One of your backup codes</span><input name="code" required maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" /></label>
            <button class="btn btn-primary btn-small" type="submit">Continue</button>
          </form>
        </details>
      </section>
      <p class="account-next">New here? <a href="#sign-up">Create an account</a></p>
    `);
    const finish = async ({ needsCode }) => {
      if (needsCode) this.showCodeStep();
      else await this.load();
    };
    this.onSubmit("sign-in", async ({ username, password }) => finish(await callAccount("/sign-in/password", { username: username.value, password: password.value })));
    this.onClick("passkey", async () => {
      this.checkPasskeys();
      await finish(await callAccount("/sign-in", await usePasskey(await callAccount("/sign-in/options", {}))));
    });
    this.onSubmit("forgot", async ({ login }) => {
      await callAccount("/password/forgot", { login: login.value });
      this.say("If that account has a confirmed email address, a reset link is on its way. It works for one hour. Look in your spam folder too.");
    });
    this.onSubmit("recover", async ({ code }) => {
      await callAccount("/recover", { code: code.value });
      this.showNewPassword();
    });
  }

  showSignUp() {
    if (this.paused) return this.showPaused();
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="sign-up-title">
        <h2 id="sign-up-title" tabindex="-1">Create account</h2>
        <form data-form="sign-up">
          <label class="field"><span>Username</span><input name="username" required minlength="3" maxlength="30" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]+" title="Letters, numbers, dots, dashes and underscores" autocomplete="username" autocapitalize="none" spellcheck="false" /></label>
          ${emailField()}
          ${this.newPasswordField()}
          ${optionalFields()}
          <div class="bot-check" data-bot-check></div>
          <button class="btn btn-primary" type="submit">Create account</button>
        </form>
        <p class="account-or"><span>or</span></p>
        <button class="btn btn-ghost" type="button" data-action="passkey">Use a passkey instead</button>
        <p class="account-hint">Fill in a username and email first, and leave the passwords empty. A passkey signs you in with your fingerprint, face or screen lock, so there is no password to remember.</p>
      </section>
      <p class="account-next">Already have an account? <a href="#sign-in">Sign in</a></p>
    `);
    const finish = ({ recoveryCodes, pinSent }) => {
      const email = form.elements.email.value;
      this.signedOut = false;
      this.showRecoveryCodes(recoveryCodes, pinSent ? { done: "Next: confirm your email", next: () => this.showPinStep(email) } : { done: "Go to my account" });
    };
    const form = this.view.querySelector("form");
    const nextToken = this.botCheckKey && startBotCheck(this.view.querySelector("[data-bot-check]"), this.botCheckKey);
    const botToken = async () => {
      if (!nextToken) return;
      this.say("Checking that you're a person\u2026");
      return nextToken().finally(() => this.say(""));
    };
    this.onSubmit("sign-up", async (fields) => finish(await callAccount("/sign-up/password", { username: fields.username.value, password: fields.password.value, ...typedProfile(fields), botToken: await botToken() })));
    const passkeySignUp = async () => {
      const fields = form.elements;
      // Everything but the passwords has to be right.
      if (!checkFields([fields.username, fields.email, fields.phone])) return;
      this.checkPasskeys();
      const profile = typedProfile(fields);
      const passkey = await createPasskey(await callAccount("/sign-up/options", { username: fields.username.value, ...profile, botToken: await botToken() }));
      finish(await callAccount("/sign-up", { passkey, ...profile }));
    };
    this.onClick("passkey", passkeySignUp, form);
  }

  // An admin can pause new accounts (worker/admin/sign-ups.js).
  showPaused() {
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="paused-title">
        <h2 id="paused-title" tabindex="-1">New accounts are paused</h2>
        <p>You can't create an account right now. The rest of the site works without one, and you can still <a href="/contact/">send me a message</a>.</p>
      </section>
      <p class="account-next">Already have an account? <a href="#sign-in">Sign in</a></p>
    `);
  }

  checkPasskeys() {
    if (!passkeysWork()) throw new Error("This browser can't use passkeys. Use a password instead.");
  }

  // After a backup code. It is used up by now, so this is the moment to set a new way in.
  showNewPassword() {
    this.signedOut = false;
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="new-password-title">
        <h2 id="new-password-title" tabindex="-1">Choose a new password</h2>
        <p>You're signed in, and that backup code is now used up.</p>
        <form data-form="new-password">
          ${this.newPasswordField("New password")}
          <div class="account-actions">
            <button class="btn btn-primary" type="submit">Save password</button>
            <button class="btn btn-ghost" type="button" data-action="skip">Skip</button>
          </div>
        </form>
      </section>
    `);
    this.onSubmit("new-password", async ({ password }) => {
      await callAccount("/password", { password: password.value });
      await this.load();
      this.say("Your new password is saved, and every other device is signed out.");
    });
    this.onClick("skip", () => this.load());
  }

  // Opened from the link in a reset email.
  showReset() {
    const token = this.resetToken;
    this.resetToken = null;
    this.show(html`
      <section class="portal-panel account-form" aria-labelledby="reset-title">
        <h2 id="reset-title" tabindex="-1">Choose a new password</h2>
        <form data-form="reset">
          ${this.newPasswordField("New password")}
          <button class="btn btn-primary" type="submit">Save password</button>
        </form>
      </section>
      <p class="account-next">Link expired? <a href="#sign-in">Sign in</a> has a way to get a new one.</p>
    `);
    this.signedOut = true;
    this.onSubmit("reset", async ({ password }) => {
      const { needsCode } = await callAccount("/password/reset", { token, password: password.value });
      if (needsCode) return this.showCodeStep();
      await this.load();
      this.say("Your new password is saved, and every other device is signed out.");
    });
  }

  // Only for accounts with an authenticator app turned on.
  showCodeStep() {
    this.show(html`
      <section class="portal-panel" aria-labelledby="code-title">
        <h2 id="code-title" tabindex="-1">Enter your code</h2>
        <p>Open your authenticator app and type the six digits it shows for this site.</p>
        <form data-form="code">
          <label class="field"><span>Six-digit code</span><input name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" title="The code is six digits." maxlength="7" /></label>
          <div class="account-actions">
            <button class="btn btn-primary" type="submit">Sign in</button>
            <button class="btn btn-ghost" type="button" data-action="back">Start again</button>
          </div>
        </form>
      </section>
      <p class="account-next">Lost your phone? Start again, choose "Forgot your password", and use a backup code.</p>
    `);
    this.onSubmit("code", async ({ code }) => {
      try {
        await callAccount("/sign-in/code", { code: code.value });
      } catch (error) {
        code.value = "";
        if (error.code === "restart") this.showSignIn();
        throw error;
      }
      await this.load();
    });
    this.onClick("back", async () => this.showSignIn());
  }

  savedProjects(saved) {
    return html`
      <section class="portal-panel" aria-labelledby="saved-title">
        <h2 id="saved-title" tabindex="-1">Saved projects</h2>
        ${saved.length ? "" : html`<p>Nothing saved yet. Choose "Save" on a project on <a href="/projects/">the Projects page</a>.</p>`}
        <ul class="security-list">
          ${saved.map((item, index) => {
            // A project can leave the site after somebody saved it.
            const { title, href } = savableProjects[item.project] ?? { title: "A project that is no longer on this site" };
            return html`
              <li>
                <p class="security-what">${href ? html`<a href="${href}">${title}</a>` : title}</p>
                <p class="security-when">Saved ${day(item.createdAt)}</p>
                ${item.notes ? html`<p class="saved-notes">${item.notes}</p>` : ""}
                <details>
                  <summary>Notes<span class="visually-hidden"> for ${title}</span></summary>
                  <form data-form="saved-${index}">
                    <label class="field"><span>Notes</span><textarea name="notes" rows="4" maxlength="2000" placeholder="Ask how the sign-in was tested">${item.notes}</textarea></label>
                    <div class="account-actions">
                      <button class="btn btn-primary btn-small" type="submit">Save</button>
                      <button class="btn btn-small btn-ghost" type="button" data-action="remove-saved-${index}">Remove project</button>
                    </div>
                  </form>
                </details>
              </li>`;
          })}
        </ul>
      </section>
    `;
  }

  pastMessages(messages) {
    return html`
      <section class="portal-panel" aria-labelledby="messages-title">
        <h2 id="messages-title">Past messages</h2>
        ${messages.length ? "" : html`<p>Messages you send me while signed in show up here, with the replies. <a href="/contact/">Write one</a>.</p>`}
        <ul class="security-list">
          ${messages.map(
            (message, index) => html`
              <li>
                <div class="security-row">
                  <div>
                    <p class="saved-notes">${message.message || "(no message)"}</p>
                    <p class="security-when">Sent ${day(message.createdAt)}</p>
                  </div>
                  <button class="btn btn-small btn-ghost" type="button" data-action="remove-message-${index}">Remove<span class="visually-hidden"> the message from ${day(message.createdAt)}</span></button>
                </div>
                ${accountTalk(message, index)}
              </li>`
          )}
        </ul>
      </section>
    `;
  }

  // The PIN form, for the last step of signing up and for the account page.
  // Phones may drop this page while the email is open, so it has to be in both.
  pinPanel(email, later) {
    return html`
      <section class="portal-panel account-form" aria-labelledby="pin-title">
        <h2 id="pin-title" tabindex="-1">Confirm your email</h2>
        <p>Enter the six-digit PIN we send to <strong>${email}</strong>. After that you can sign in with your email and reset a forgotten password.</p>
        <form data-form="email-pin">
          <label class="field"><span>PIN</span><input class="pin-input" name="code" required inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" title="The PIN is six digits." maxlength="7" /></label>
          <div class="account-actions">
            <button class="btn btn-primary btn-small" type="submit">Confirm</button>
            <button class="btn btn-small btn-ghost" type="button" data-action="send-pin">Send a new PIN</button>
            ${later ? html`<button class="btn btn-small btn-ghost" type="button" data-action="later">Do this later</button>` : ""}
          </div>
        </form>
      </section>
    `;
  }

  watchPinPanel() {
    this.onSubmit("email-pin", async ({ code }) => {
      await callAccount("/email/confirm", { code: code.value });
      await this.load();
      this.say("Your email address is confirmed. You can sign in with it now.");
    });
    this.onClick("send-pin", async () => {
      await callAccount("/email/send", {});
      this.say("A new PIN is on its way. Look in your spam folder too.");
    });
    this.onClick("later", () => this.load());
  }

  showPinStep(email) {
    this.account = null;
    this.show(this.pinPanel(email, true));
    this.watchPinPanel();
  }

  details({ emailOn, profile }) {
    const confirmed = !profile || !emailOn ? "" : profile.emailConfirmed ? " (confirmed)" : " (not confirmed yet)";
    const rows = profile ? [["Email", profile.email + confirmed], ["Full name", profile.fullName], ["Phone", profile.phone], ["Home city", profile.city]] : [];
    return html`
      <section class="portal-panel" aria-labelledby="details-title">
        <h2 id="details-title">Your details</h2>
        ${profile ? "" : html`<p>This account has no email address yet.</p>`}
        <dl class="account-details">
          ${rows.map(([name, value]) => html`<div><dt>${name}</dt><dd>${value || "Not added"}</dd></div>`)}
        </dl>
        <details>
          <summary>${profile ? "Edit details" : "Add your details"}</summary>
          <form data-form="profile">
            ${emailField(profile?.email)}
            ${optionalFields(profile ?? {})}
            <button class="btn btn-primary btn-small" type="submit">Save details</button>
          </form>
        </details>
      </section>
    `;
  }

  showAccount(account, options) {
    this.account = account;
    const needsPin = account.emailOn && account.profile && !account.profile.emailConfirmed;
    this.show(html`
      ${needsPin ? this.pinPanel(account.profile.email) : ""}
      <section class="portal-panel" aria-labelledby="account-title">
        <div class="account-who">
          <span class="account-picture">${account.photo ? profilePhoto(account.photo) : personIcon}</span>
          <div>
            <h2 id="account-title" tabindex="-1">Hello, ${account.name}</h2>
            <p>Member since ${day(account.createdAt)}</p>
            ${newReplies(account.messages)}
          </div>
        </div>
        <div class="account-actions">
          <label class="btn btn-small btn-ghost photo-button">${account.photo ? "Change photo" : "Add a photo"}<input class="visually-hidden" type="file" accept="image/*" data-photo /></label>
          ${account.photo ? html`<button class="btn btn-small btn-ghost" type="button" data-action="remove-photo">Remove photo</button>` : ""}
        </div>
        <p class="account-hint">Only you see your photo.</p>
        <div class="account-actions account-main-actions">
          ${account.admin ? html`<a class="btn btn-primary btn-small" href="/admin/">Admin page</a>` : ""}
          <a class="btn btn-primary btn-small" href="/account/security/">Security settings</a>
          <button class="btn btn-small btn-ghost" type="button" data-action="sign-out">Sign out</button>
        </div>
      </section>
      ${this.savedProjects(account.savedProjects)}
      ${this.pastMessages(account.messages)}
      ${this.details(account)}
    `, options);
    account.savedProjects.forEach(({ id, version }, index) => {
      this.onSubmit(`saved-${index}`, async ({ notes }) => {
        try {
          await callAccount("/saved/update", { id, version, notes: notes.value });
        } catch (error) {
          // Keep what was typed in view, and say how to go on.
          if (error.code === "changed") throw new Error(`${error.message} Copy what you typed, then reload the page to see the newest version.`);
          throw error;
        }
        await this.load();
        this.say("Notes saved.");
      });
      this.onClick(`remove-saved-${index}`, async () => {
        await callAccount("/saved/remove", { id });
        await this.load();
        this.say("Project removed from your account.");
      });
    });
    account.messages.forEach((message, index) => watchAccountTalk(this, message, index, "messages"));
    account.messages.forEach(({ id }, index) =>
      this.onClick(`remove-message-${index}`, async () => {
        await callAccount("/messages/remove", { id });
        await this.load();
        this.say("Removed from your account. I still have the message I received. The privacy page says how to have it deleted.");
      })
    );
    this.onSubmit("profile", async (fields) => {
      const { pinSent } = await callAccountVerified("/profile", typedProfile(fields));
      if (pinSent) return this.showPinStep(fields.email.value);
      await this.load();
      this.say("Your details are saved.");
    });
    if (needsPin) this.watchPinPanel();
    const picker = this.view.querySelector("[data-photo]");
    picker.addEventListener("change", () =>
      this.run(picker, async () => {
        const [file] = picker.files;
        if (!file) return;
        this.say("Saving your photo\u2026");
        picker.value = ""; // so the same photo can be picked again
        await callAccount("/photo", await squarePhoto(file));
        await this.load();
        this.say("Photo saved.");
      })
    );
    this.onClick("remove-photo", async () => {
      await callAccount("/photo/remove", {});
      await this.load();
      this.say("Photo removed.");
    });
    this.onClick("sign-out", signOut);
  }
}
