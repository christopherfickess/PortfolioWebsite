// Saved projects and past contact messages. They live in the account, so every device
// that signs in sees the same ones.
import { savableProjects } from "../../src/data/savable-projects.js";
import { ApiError, json, now } from "./http.js";
import { findSession, requireSession } from "./sessions.js";

const MAX_SAVED = 100;
const MAX_MESSAGES = 50;
const MAX_NOTES = 2000;

export async function listSaved(env, userId) {
  const [savedProjects, messages] = await env.DB.batch([
    env.DB.prepare("SELECT id, project, notes, version, created_at AS createdAt FROM saved_projects WHERE user_id = ? ORDER BY id DESC").bind(userId),
    env.DB.prepare("SELECT id, message, created_at AS createdAt FROM contact_messages WHERE user_id = ? ORDER BY id DESC").bind(userId),
  ]);
  return { savedProjects: savedProjects.results, messages: messages.results };
}

// Saving a project that is saved already changes nothing.
export async function saveProject(request, env, body) {
  const session = await requireSession(request, env);
  const project = String(body.project);
  if (!Object.hasOwn(savableProjects, project)) throw new ApiError(400, "That project can't be saved.");
  const { meta } = await env.DB.prepare(
    "INSERT INTO saved_projects (user_id, project, created_at) SELECT ?1, ?2, ?3 WHERE (SELECT COUNT(*) FROM saved_projects WHERE user_id = ?1) < ?4 ON CONFLICT DO NOTHING"
  ).bind(session.user_id, project, now(), MAX_SAVED).run();
  if (!meta.changes) {
    const already = await env.DB.prepare("SELECT 1 FROM saved_projects WHERE user_id = ? AND project = ?").bind(session.user_id, project).first();
    if (!already) throw new ApiError(400, `An account can hold ${MAX_SAVED} projects. Remove one first.`);
  }
  return json({ ok: true });
}

export async function updateSaved(request, env, body) {
  const session = await requireSession(request, env);
  const notes = String(body.notes ?? "").trim();
  if (notes.length > MAX_NOTES) throw new ApiError(400, `Keep the notes to ${MAX_NOTES} characters.`);
  const { meta } = await env.DB.prepare("UPDATE saved_projects SET notes = ?, version = version + 1 WHERE id = ? AND user_id = ? AND version = ?")
    .bind(notes, Number(body.id) || 0, session.user_id, Number(body.version) || 0)
    .run();
  if (!meta.changes) throw new ApiError(409, "This project's notes were changed or removed on another device, so your edit wasn't saved.", "changed");
  return json({ ok: true });
}

const removeFrom = (table) => async (request, env, body) => {
  const session = await requireSession(request, env);
  await env.DB.prepare(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`).bind(Number(body.id) || 0, session.user_id).run();
  return json({ ok: true });
};
export const removeSaved = removeFrom("saved_projects");
export const removeMessage = removeFrom("contact_messages");

// Called once a contact message is sent. receivedId is its number in the inbox (admin/messages.js).
// Returns whether it was saved. It never fails, because the message itself has already gone through.
export async function rememberMessage(request, env, message, receivedId) {
  try {
    const session = await findSession(request, env);
    if (!session) return false;
    await env.DB.batch([
      env.DB.prepare("INSERT INTO contact_messages (user_id, message, created_at, received_id) VALUES (?, ?, ?, ?)").bind(session.user_id, message, now(), receivedId ?? null),
      env.DB.prepare("DELETE FROM contact_messages WHERE user_id = ?1 AND id NOT IN (SELECT id FROM contact_messages WHERE user_id = ?1 ORDER BY id DESC LIMIT ?2)").bind(session.user_id, MAX_MESSAGES),
    ]);
    return true;
  } catch (error) {
    console.error("The message was sent but not saved to the account:", error.message);
    return false;
  }
}
