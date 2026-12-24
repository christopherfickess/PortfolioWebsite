// GET /api/uptime: the Observability page's uptime data. The browser calls this
// instead of UptimeRobot, so the API key (the UPTIMEROBOT_API_KEY secret)
// stays on the server, and only the fields the page shows are sent back.
//
// UptimeRobot v3 API: GET /monitors lists every monitor, and
// GET /monitors/{id}/stats/uptime gives one monitor's 30-day numbers, so a
// refresh costs 1 + (number of monitors) calls. The free plan allows 10 calls
// a minute, which is why answers are cached. If a refresh fails, the last good
// answer is sent instead.
//
// The cache is Cloudflare's Cache API: each Cloudflare location keeps its own
// copy, and it only works on a custom domain (not on workers.dev).

const FRESH_FOR_MS = 150000; // under the 5-minute monitor check interval
const KEEP_FOR_SECONDS = 86400; // how long an old answer can stand in for a failed refresh

function normalizeStatus(raw) {
  if (typeof raw === "string") {
    const status = raw.toLowerCase();
    if (status.includes("down")) return "down";
    if (status.includes("pause")) return "paused";
    if (status.includes("up")) return "up";
    return "unknown";
  }
  return "unknown";
}

async function fetchUptimePercent(apiKey, monitorId) {
  const from = new Date(Date.now() - 30 * 86400000).toISOString();
  const to = new Date().toISOString();
  const url =
    "https://api.uptimerobot.com/v3/monitors/" +
    monitorId +
    "/stats/uptime?from=" +
    encodeURIComponent(from) +
    "&to=" +
    encodeURIComponent(to);
  try {
    const response = await fetch(url, { headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" } });
    if (!response.ok) return null;
    const stats = await response.json();
    return {
      uptimePercent: typeof stats.uptime === "number" ? stats.uptime : null,
      incidentCount: typeof stats.incident_count === "number" ? stats.incident_count : null,
      mtbfSeconds: typeof stats.mtbf === "number" ? stats.mtbf : null,
    };
  } catch {
    return null;
  }
}

async function buildSnapshot(apiKey) {
  const response = await fetch("https://api.uptimerobot.com/v3/monitors", {
    headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
  });
  if (!response.ok) throw new Error("UptimeRobot API " + response.status);

  const data = await response.json();
  const rawMonitors = Array.isArray(data) ? data : data.data || data.monitors || [];

  const uptimeStats = await Promise.all(rawMonitors.map((monitor) => fetchUptimePercent(apiKey, monitor.id)));

  return rawMonitors.map((monitor, index) => ({
    name: monitor.friendlyName || monitor.friendly_name || monitor.name || "Unnamed monitor",
    url: monitor.url || monitor.link || null,
    status: normalizeStatus(monitor.status),
    stateDurationSeconds: typeof monitor.currentStateDuration === "number" ? monitor.currentStateDuration : null,
    intervalSeconds: typeof monitor.interval === "number" ? monitor.interval : null,
    sslExpiryDateTime: monitor.sslExpiryDateTime || null,
    domainExpireDate: monitor.domainExpireDate || null,
    lastIncident: monitor.lastIncident
      ? {
          startedAt: monitor.lastIncident.startedAt || monitor.lastIncident.started_at || null,
          endedAt: monitor.lastIncident.endedAt || monitor.lastIncident.ended_at || null,
        }
      : null,
    monitoringSince: monitor.createDateTime || null,
    type: monitor.type || null,
    region: Array.isArray(monitor.regionalData?.REGION) ? monitor.regionalData.REGION.join(", ") : null,
    timeoutSeconds: typeof monitor.timeout === "number" ? monitor.timeout : null,
    expectedCodes: Array.isArray(monitor.successHttpResponseCodes) ? monitor.successHttpResponseCodes : null,
    tags: Array.isArray(monitor.tags) ? monitor.tags : [],
    maintenanceWindowCount: Array.isArray(monitor.maintenanceWindows) ? monitor.maintenanceWindows.length : 0,
    uptimePercent30d: uptimeStats[index]?.uptimePercent ?? null,
    incidentCount30d: uptimeStats[index]?.incidentCount ?? null,
    mtbfSeconds: uptimeStats[index]?.mtbfSeconds ?? null,
  }));
}

function jsonResponse(body, status, cacheState) {
  const headers = { "content-type": "application/json", "x-content-type-options": "nosniff", "cache-control": "no-store" };
  if (cacheState) headers["x-uptime-cache"] = cacheState;
  return new Response(JSON.stringify(body), { status, headers });
}

export async function handleUptime(request, env, context) {
  if (request.method !== "GET") return jsonResponse({ error: "Use GET." }, 405);
  const apiKey = env.UPTIMEROBOT_API_KEY;
  if (!apiKey) return jsonResponse({ error: "Uptime monitoring isn't configured yet." }, 503);

  const cache = caches.default;
  const cacheKey = new URL("/api/uptime", request.url).href;
  const cachedResponse = await cache.match(cacheKey);
  const cached = cachedResponse ? await cachedResponse.json() : null;
  if (cached && Date.now() - cached.fetchedAt < FRESH_FOR_MS) {
    return jsonResponse({ monitors: cached.monitors }, 200, "hit");
  }

  try {
    const monitors = await buildSnapshot(apiKey);
    const snapshot = new Response(JSON.stringify({ fetchedAt: Date.now(), monitors }), {
      headers: { "content-type": "application/json", "cache-control": `max-age=${KEEP_FOR_SECONDS}` },
    });
    context.waitUntil(cache.put(cacheKey, snapshot));
    return jsonResponse({ monitors }, 200, "miss");
  } catch (error) {
    console.error("Uptime refresh failed:", error.message);
    if (cached) return jsonResponse({ monitors: cached.monitors }, 200, "stale");
    return jsonResponse({ error: "Couldn't reach UptimeRobot right now." }, 502);
  }
}
