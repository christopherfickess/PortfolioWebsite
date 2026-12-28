// The list of what admins did. Entries hold ids and no names, so nothing about a visitor stays behind here.
import { json, now } from "../account/http.js";

const KEEP_FOR = 365 * 24 * 3600;
const SHOWN = 300; // also in src/scripts/admin/activity.js

// What was done has already happened, so a failure here is only written to the log.
export async function remember(env, userId, action, subject) {
  try {
    const time = now();
    await env.DB.batch([
      env.DB.prepare("DELETE FROM admin_activity WHERE created_at <= ?").bind(time - KEEP_FOR),
      env.DB.prepare("INSERT INTO admin_activity (user_id, action, subject, created_at) VALUES (?, ?, ?, ?)").bind(userId, action, action.endsWith("-deleted") ? "" : String(subject ?? ""), time),
    ]);
  } catch (error) {
    console.error("The activity list missed something:", error.message);
  }
}

// title is who a message is from, or null once it is deleted.
export async function latestActivity(env, most = SHOWN) {
  const { results } = await env.DB.prepare(
    `SELECT admin_activity.id, users.name AS who, action, admin_activity.created_at AS createdAt,
      CASE WHEN action LIKE 'message-%' THEN (SELECT name FROM inbox WHERE id = CAST(subject AS INTEGER)) END AS title
      FROM admin_activity LEFT JOIN users ON users.id = user_id ORDER BY admin_activity.id DESC LIMIT ?`
  ).bind(most).all();
  return results;
}

export const listActivity = async (request, env) => json({ activity: await latestActivity(env) });

// The page makes the spreadsheets itself, and says so here because they hold people's details.
export async function noteExport() {
  return json({ ok: true });
}
