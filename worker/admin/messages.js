// Contact form messages, kept for the admins to answer.
import { ApiError, json, now } from "../account/http.js";
import { findSession } from "../account/sessions.js";
import { exportConversation, withConversations } from "../conversation/index.js";

const KEEP_FOR = 365 * 24 * 3600; // also in src/pages/privacy/index.astro
const MOST = 5000;
const SHOWN = 500; // also in src/scripts/admin/messages.js
const STATUSES = ["new", "later", "answered"];

// Called by the contact form after its email is sent. Returns the number it is kept under, if it was.
// It never fails, because the message itself has already gone through.
export async function keepMessage(request, env, { name, email, message }) {
  try {
    const session = await findSession(request, env);
    const time = now();
    const [, added] = await env.DB.batch([
      env.DB.prepare("DELETE FROM inbox WHERE created_at <= ?").bind(time - KEEP_FOR),
      env.DB.prepare("INSERT INTO inbox (user_id, name, email, message, created_at) SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM inbox) < ? RETURNING id").bind(session?.user_id ?? null, name, email, message, time, MOST),
    ]);
    if (!added.meta.changes) console.error(`The message was emailed but not kept: there are ${MOST} already.`);
    return added.results[0]?.id;
  } catch (error) {
    console.error("The message was emailed but not kept:", error.message);
  }
}

// Also removes the ones that are too old, in case no new message has come in for a while.
export async function listMessages(env) {
  const [, { results }] = await env.DB.batch([
    env.DB.prepare("DELETE FROM inbox WHERE created_at <= ?").bind(now() - KEEP_FOR),
    env.DB.prepare("SELECT inbox.id, users.name AS account, inbox.name, email, message, status, waiting, inbox.created_at AS createdAt FROM inbox LEFT JOIN users ON users.id = user_id ORDER BY waiting DESC, status = 'answered', inbox.id DESC LIMIT ?").bind(SHOWN),
  ]);
  return withConversations(env, results);
}

// For the sender's own download of their data.
export async function messagesFrom(env, userId) {
  const { results } = await env.DB.prepare("SELECT id, name, email, message, created_at AS createdAt FROM inbox WHERE user_id = ? ORDER BY id DESC").bind(userId).all();
  return Promise.all(results.map(async ({ id, ...rest }) => ({ ...rest, emails: await exportConversation(env, id) })));
}

export async function markMessage(request, env, body) {
  if (!STATUSES.includes(body.status)) throw new ApiError(400, "That can't be done with a message.");
  const { meta } = await env.DB.prepare("UPDATE inbox SET status = ?, waiting = 0 WHERE id = ?").bind(body.status, Number(body.id) || 0).run();
  if (!meta.changes) throw new ApiError(404, "That message isn't there any more.");
  return json({ ok: true });
}

export async function deleteMessage(request, env, body) {
  await env.DB.prepare("DELETE FROM inbox WHERE id = ?").bind(Number(body.id) || 0).run();
  return json({ ok: true });
}
