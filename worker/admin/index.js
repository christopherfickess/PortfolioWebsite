// The admin API, under /api/account/admin. account/index.js runs it, with the
// same checks on where a request comes from and how many there are.
import { ApiError, json } from "../account/http.js";
import { canReply, sendReply } from "../conversation/index.js";
import { adminOnly, findAdmin } from "./access.js";
import { latestActivity, listActivity, noteExport } from "./activity.js";
import { deleteMessage, listMessages, markMessage } from "./messages.js";
import { deletePerson, listPeople } from "./people.js";
import { deleteReply, listReplies, saveReply } from "./replies.js";
import { pauseSignUps, signUpsPaused } from "./sign-ups.js";

// Everything the page starts with. An admin without a second step is told to turn it on.
async function overview(request, env) {
  const admin = await findAdmin(request, env);
  if (!admin) throw new ApiError(404, "Not found.");
  if (!admin.ready) return json({ state: "needs-two-steps" });
  const [messages, people, replies, paused, latest] = await Promise.all([listMessages(env), listPeople(env), listReplies(env), signUpsPaused(env), latestActivity(env, 5)]);
  return json({ state: "ok", messages, ...people, replies, paused, latest, canReply: canReply(env) });
}

// What each one does, and its name in the activity list if it changes something.
const PROTECTED_ROUTES = {
  "GET /api/account/admin/activity": [listActivity],
  "POST /api/account/admin/messages/mark": [markMessage, ({ status }) => `message-${status}`],
  "POST /api/account/admin/messages/reply": [sendReply, "message-replied"],
  "POST /api/account/admin/messages/delete": [deleteMessage, "message-deleted"],
  "POST /api/account/admin/people/delete": [deletePerson, "account-deleted"],
  "POST /api/account/admin/sign-ups": [pauseSignUps, ({ paused }) => (paused ? "signups-paused" : "signups-opened")],
  "POST /api/account/admin/replies/save": [saveReply, "reply-saved"],
  "POST /api/account/admin/replies/delete": [deleteReply, "reply-deleted"],
  "POST /api/account/admin/exported": [noteExport, "list-downloaded"],
};
export const PROTECTED_PATHS = Object.keys(PROTECTED_ROUTES);

export const ADMIN_ROUTES = {
  "GET /api/account/admin": overview,
  ...Object.fromEntries(Object.entries(PROTECTED_ROUTES).map(([name, [work, action]]) => [name, adminOnly(work, action)])),
};
