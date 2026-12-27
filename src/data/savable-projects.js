// The projects a visitor can save to their account. The names on the left are stored in the
// database, so don't change them. The Projects page, the account page and worker/account/saved.js use this.
import { projectLinks } from "./project-links.js";

export const savableProjects = {
  starlight: { title: "Starlight", href: "/projects/#starlight" },
  "travel-advisor": { title: "Gredin Travel Advisor", href: "/projects/travel-site/" },
  cutlist: { title: "CutList", href: "/projects/#cutlist" },
  "photography-studio": { title: "Fox & Fern Photography", href: projectLinks.photographyStudio },
};
