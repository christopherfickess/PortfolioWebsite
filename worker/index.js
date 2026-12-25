// The site's only server code. Cloudflare sends /api/* here (see
// run_worker_first in wrangler.jsonc) and serves every other path from dist/.
import { handleContact } from "./contact.js";
import { handleMetrics } from "./metrics.js";
import { handleUptime } from "./uptime.js";

export default {
  async fetch(request, env, context) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/contact") return handleContact(request, env);
    if (pathname === "/api/uptime") return handleUptime(request, env, context);
    if (pathname === "/api/metrics" || pathname.startsWith("/api/metrics/")) return handleMetrics(request, env, context);
    return new Response("Not found", { status: 404 });
  },
};
