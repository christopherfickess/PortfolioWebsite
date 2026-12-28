// Works out what the admin page shows from what the server sent: dates, searches, replies and spreadsheets.
import { savableProjects } from "../../data/savable-projects.js";

const DAY = 24 * 3600 * 1000;

// "2027-06-12" where the admin is.
export const dayOf = (date = new Date()) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, "0")).join("-");
const daysBetween = (from, to) => Math.round((Date.parse(dayOf(to)) - Date.parse(dayOf(from))) / DAY);

// "today", "yesterday", "5 days ago", and then the date.
export function ago(seconds, now = new Date()) {
  const date = new Date(seconds * 1000);
  const days = daysBetween(date, now);
  if (days < 1) return "today";
  if (days === 1) return "yesterday";
  return days < 30 ? `${days} days ago` : `on ${date.toLocaleDateString("en-US", { dateStyle: "medium" })}`;
}

export const counted = (count, one, more = `${one}s`) => `${count} ${count === 1 ? one : more}`;

// A project can leave the site after somebody saved it.
export const projectTitle = (project) => savableProjects[project]?.title ?? "A project that is no longer on this site";

const fold = (text) => String(text).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
// Whether every word that was typed is somewhere in the text.
export const matches = (typed, text) => fold(typed).split(/\s+/).filter(Boolean).every((word) => fold(text).includes(word));

// "Pat Lee" as "PL", for the round badge next to an account.
export const initials = (name) => name.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((word) => [...word][0].toUpperCase()).join("") || "?";

// "{name}" in a saved reply becomes the visitor's first name.
export const fillReply = (text, name) => text.replaceAll("{name}", () => name.trim().split(/\s+/)[0] || "there");

export const mailLink = (email, text = "") => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent("Your message to Chris Fickess")}${text && `&body=${encodeURIComponent(text.replaceAll("\n", "\r\n"))}`}`;

// A spreadsheet file. A cell that starts like a formula gets a ' in front, because visitors write some of these texts.
export function spreadsheet(columns, rows) {
  const cell = (value) => {
    const text = String(value ?? "");
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return `\ufeff${[Object.values(columns), ...rows.map((row) => Object.keys(columns).map((name) => row[name]))].map((cells) => cells.map(cell).join(",")).join("\r\n")}\r\n`;
}
