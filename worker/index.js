// The site's only server code. Cloudflare sends /api/* and /admin/ here (see
// run_worker_first in wrangler.jsonc) and serves every other path from dist/.
import { handleAccount } from "./account/index.js";
import { adminPage } from "./admin/access.js";
import { handleContact } from "./contact.js";
import { receiveAnswer } from "./conversation/index.js";
import { handleMetrics } from "./metrics.js";
import { notFound } from "./not-found.js";
import { handleUptime } from "./uptime.js";

// Cloudflare runs this one by itself (see durable_objects in wrangler.jsonc).
export { PasswordHasher } from "./account/hasher.js";

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/contact") return handleContact(request, env);
    if (pathname === "/api/account" || pathname.startsWith("/api/account/")) return handleAccount(request, env, context);
    if (pathname === "/api/uptime") return handleUptime(request, env, context);
    if (pathname === "/api/metrics" || pathname.startsWith("/api/metrics/")) return handleMetrics(request, env, context);
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return adminPage(request, env);
    return notFound(request, env);
  },

  // An email to REPLY_ADDRESS (wrangler.jsonc): a visitor answered.
  async email(message, env) {
    await receiveAnswer(message, env);
  },
};
