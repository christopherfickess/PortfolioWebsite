// The visitors' accounts, as the admins see them. Their notes, phone number and home city are left out on purpose:
// the privacy page (src/pages/privacy/index.astro) says what is shown here.
import { ApiError, json, now } from "../account/http.js";
import { removeUser } from "../account/security.js";
import { requireFreshSession } from "../account/sessions.js";

const SHOWN = 500; // also in src/scripts/admin/people.js
const RECENT = 30 * 24 * 3600;

export async function listPeople(env) {
  const [people, counts, popular] = await env.DB.batch([
    env.DB.prepare(
      `SELECT users.id, users.name, users.created_at AS createdAt, coalesce(email, '') AS email, coalesce(full_name, '') AS fullName, confirmed_at IS NOT NULL AS confirmed,
        (SELECT MAX(last_seen_at) FROM sessions WHERE user_id = users.id AND expires_at > ?1) AS seenAt,
        (SELECT json_group_array(project) FROM saved_projects WHERE user_id = users.id) AS projects,
        (SELECT COUNT(*) FROM inbox WHERE user_id = users.id) AS messages,
        EXISTS (SELECT 1 FROM admins WHERE user_id = users.id) AS admin
        FROM users LEFT JOIN profiles ON profiles.user_id = users.id ORDER BY users.created_at DESC, users.id LIMIT ?2`
    ).bind(now(), SHOWN),
    env.DB.prepare("SELECT COUNT(*) AS everyone, COALESCE(SUM(created_at > ?), 0) AS recent FROM users").bind(now() - RECENT),
    env.DB.prepare("SELECT project, COUNT(*) AS count FROM saved_projects GROUP BY project ORDER BY count DESC, project"),
  ]);
  return {
    people: people.results.map((person) => ({ ...person, confirmed: Boolean(person.confirmed), admin: Boolean(person.admin), projects: JSON.parse(person.projects) })),
    counts: counts.results[0],
    popular: popular.results,
  };
}

// It can't be undone, so it needs a recent sign-in, like deleting one's own account.
export async function deletePerson(request, env, body) {
  await requireFreshSession(request, env);
  const id = String(body.id ?? "");
  const found = await env.DB.prepare("SELECT EXISTS (SELECT 1 FROM admins WHERE user_id = users.id) AS admin FROM users WHERE id = ?").bind(id).first();
  if (!found) throw new ApiError(404, "That account isn't there any more.");
  if (found.admin) throw new ApiError(400, "That is an admin's account. Remove them as an admin on GitHub first.");
  await removeUser(env, id);
  return json({ ok: true });
}
