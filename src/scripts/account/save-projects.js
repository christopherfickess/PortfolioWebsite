// The "Save" buttons on the Projects page. The server is only asked when one is pressed.
import { callAccount } from "./account-api.js";
import { html } from "./core.js";

document.querySelectorAll("[data-save-project]").forEach((button) =>
  button.addEventListener("click", async () => {
    const status = button.parentElement.querySelector("[role=status]");
    button.disabled = true;
    try {
      await callAccount("/saved", { project: button.dataset.saveProject });
      button.textContent = "Saved";
      status.innerHTML = String(html`Saved to <a href="/account/">your account</a>.`);
    } catch (error) {
      status.innerHTML = String(error.code === "signed-out" ? html`<a href="/account/">Sign in or create an account</a> to save projects.` : html`${error.message}`);
    } finally {
      button.disabled = false;
    }
  })
);
