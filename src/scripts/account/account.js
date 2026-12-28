// Entry point of the account pages.
import { AccountPage } from "./account-page.js";
import { SecuritySettings } from "./security-settings.js";

[AccountPage, SecuritySettings].forEach((component) => component.define());
