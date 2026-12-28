// The account's part of the header and the mobile menu. The pages are built signed out,
// and this changes them for someone who is signed in to an account in this browser.
import { accountHint } from "./account-hint.js";
import { personIcon, profilePhoto } from "./person-icon.js";
import { html } from "./core.js";
import { watchSignOut } from "./sign-out.js";

const picture = document.querySelector(".account-link");
const links = document.querySelector("[data-account-links]");
const signedOutLinks = links.innerHTML;

function update() {
  const hint = accountHint();
  picture.innerHTML = String(hint?.photo ? profilePhoto(hint.photo) : personIcon);
  // A photo that is gone (signed out elsewhere) falls back to the outline.
  picture.querySelector("img")?.addEventListener("error", () => (picture.innerHTML = String(personIcon)));
  links.innerHTML = hint ? String(html`<a href="/account/">Your account</a><button type="button" data-sign-out>Sign out</button><span role="alert"></span>`) : signedOutLinks;
}

document.addEventListener("account-hint", update);
if (accountHint()) update();
watchSignOut(links);
