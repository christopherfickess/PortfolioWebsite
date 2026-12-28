// Admins can pause new accounts. People who have one can still sign in.
import { ApiError, json } from "../account/http.js";

export const signUpsPaused = async (env) => Boolean(await env.DB.prepare("SELECT 1 FROM sign_ups_paused").first());

export async function refuseWhilePaused(env) {
  if (await signUpsPaused(env)) throw new ApiError(403, "New accounts are paused right now. Try again another day.");
}

export async function pauseSignUps(request, env, body) {
  await env.DB.prepare(body.paused ? "INSERT INTO sign_ups_paused (id) VALUES (1) ON CONFLICT DO NOTHING" : "DELETE FROM sign_ups_paused").run();
  return json({ ok: true });
}
