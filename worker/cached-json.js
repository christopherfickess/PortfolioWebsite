// Shared by the endpoints that show another service's data (uptime.js and
// metrics.js). Answers are cached, so page views don't each cost a lookup. If
// a refresh fails, the last good answer is sent instead.
//
// The cache is Cloudflare's Cache API: each Cloudflare location keeps its own
// copy, and it only works on a custom domain (not on workers.dev).

const KEEP_FOR_SECONDS = 86400; // how long an old answer can stand in for a failed refresh

export function jsonResponse(body, status, cacheState) {
  const headers = { "content-type": "application/json", "x-content-type-options": "nosniff", "cache-control": "no-store" };
  if (cacheState) headers["x-data-cache"] = cacheState;
  return new Response(JSON.stringify(body), { status, headers });
}

// `load` fetches fresh data and returns it as an object. `source` names the
// service in error messages.
export async function cachedJson({ request, context, freshForMs, source, load }) {
  const cache = caches.default;
  const cacheKey = new URL(new URL(request.url).pathname, request.url).href;
  const cachedResponse = await cache.match(cacheKey);
  const cached = cachedResponse ? await cachedResponse.json() : null;
  if (cached && Date.now() - cached.fetchedAt < freshForMs) return jsonResponse(cached, 200, "hit");

  try {
    const answer = { fetchedAt: Date.now(), ...(await load()) };
    const snapshot = new Response(JSON.stringify(answer), {
      headers: { "content-type": "application/json", "cache-control": `max-age=${KEEP_FOR_SECONDS}` },
    });
    context.waitUntil(cache.put(cacheKey, snapshot));
    return jsonResponse(answer, 200, "miss");
  } catch (error) {
    console.error(`${source} refresh failed:`, error.message);
    if (cached) return jsonResponse(cached, 200, "stale");
    return jsonResponse({ error: `Couldn't reach ${source} right now.` }, 502);
  }
}
