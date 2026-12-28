// Replies the admins send often, to start an email from.
import { ApiError, FieldError, json, tidyText } from "../account/http.js";

const MOST = 100;
const MOST_TEXT = 1000; // also in src/scripts/admin/replies.js

export async function listReplies(env) {
  const { results } = await env.DB.prepare("SELECT id, name, text FROM saved_replies ORDER BY name COLLATE NOCASE, id").all();
  return results;
}

function nameOf(value) {
  try {
    return tidyText(value, 100, "a name");
  } catch (error) {
    throw new FieldError("name", error.message);
  }
}

// Without an id it is a new one.
export async function saveReply(request, env, body) {
  const name = nameOf(body.name);
  const text = String(body.text ?? "").replace(/\r\n?/g, "\n").trim();
  if (!text || text.length > MOST_TEXT) throw new FieldError("text", `Write up to ${MOST_TEXT} characters.`);
  const { meta } = body.id
    ? await env.DB.prepare("UPDATE saved_replies SET name = ?, text = ? WHERE id = ?").bind(name, text, Number(body.id) || 0).run()
    : await env.DB.prepare("INSERT INTO saved_replies (name, text) SELECT ?, ? WHERE (SELECT COUNT(*) FROM saved_replies) < ?").bind(name, text, MOST).run();
  if (!meta.changes) throw body.id ? new ApiError(404, "That reply isn't there any more.") : new ApiError(400, `There is room for ${MOST} replies. Delete one first.`);
  return json({ ok: true });
}

export async function deleteReply(request, env, body) {
  await env.DB.prepare("DELETE FROM saved_replies WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
