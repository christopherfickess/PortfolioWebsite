// GET /api/uptime: the Observability page's uptime data. The browser calls this
// instead of UptimeRobot, so the API key (the UPTIMEROBOT_API_KEY secret)
// stays on the server, and only the fields the page shows are sent back.
//
// UptimeRobot v3 API: GET /monitors lists every monitor, and
// GET /monitors/{id}/stats/uptime gives one monitor's 30-day numbers, so a
// refresh costs 1 + (number of monitors) calls. The free plan allows 10 calls
// a minute, which is why answers are cached (see cached-json.js).
import { cachedJson, jsonResponse } from "./cached-json.js";

const FRESH_FOR_MS = 150000; // under the 5-minute monitor check interval

// Days to leave out of a site's numbers, by host name. The portfolio's monitor
// is older than the site: it recorded the address as down until the launch on
// 2026-12-24. Counting starts on the first full day after it, and the page
// says so.
const COUNT_FROM = {
  "fickess.starlight-dogfood.me": "2026-12-25T00:00:00.000Z",
};

function countFromFor(monitorUrl) {
  try {
    return COUNT_FROM[new URL(monitorUrl).hostname] || null;
  } catch {
    return null;
  }
}

// True when `date` is before the day counting starts.
function isBefore(date, countFrom) {
  return Boolean(countFrom && date && new Date(date) < new Date(countFrom));
}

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

async function fetchUptimePercent(apiKey, monitorId, countFrom) {
  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000).toISOString();
  const countedSince = isBefore(thirtyDaysAgo, countFrom) ? countFrom : null;
  const from = countedSince || thirtyDaysAgo;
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
      countedSince, // null for the usual 30 days
      uptimePercent: typeof stats.uptime === "number" ? stats.uptime : null,
      incidentCount: typeof stats.incident_count === "number" ? stats.incident_count : null,
      mtbfSeconds: typeof stats.mtbf === "number" ? stats.mtbf : null,
    };
  } catch {
    return null;
  }
}

function lastCountedIncident(monitor) {
  if (!monitor.lastIncident) return null;
  const startedAt = monitor.lastIncident.startedAt || monitor.lastIncident.started_at || null;
  const endedAt = monitor.lastIncident.endedAt || monitor.lastIncident.ended_at || null;
  // An old incident still shows while the site is down.
  if (isBefore(startedAt, countFromFor(monitor.url)) && normalizeStatus(monitor.status) === "up") return null;
  return { startedAt, endedAt };
}

async function buildSnapshot(apiKey) {
  const response = await fetch("https://api.uptimerobot.com/v3/monitors", {
    headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
  });
  if (!response.ok) throw new Error("UptimeRobot API " + response.status);

  const data = await response.json();
  const rawMonitors = Array.isArray(data) ? data : data.data || data.monitors || [];

  const uptimeStats = await Promise.all(rawMonitors.map((monitor) => fetchUptimePercent(apiKey, monitor.id, countFromFor(monitor.url))));

  return rawMonitors.map((monitor, index) => ({
    name: monitor.friendlyName || monitor.friendly_name || monitor.name || "Unnamed monitor",
    url: monitor.url || monitor.link || null,
    status: normalizeStatus(monitor.status),
    stateDurationSeconds: typeof monitor.currentStateDuration === "number" ? monitor.currentStateDuration : null,
    intervalSeconds: typeof monitor.interval === "number" ? monitor.interval : null,
    sslExpiryDateTime: monitor.sslExpiryDateTime || null,
    domainExpireDate: monitor.domainExpireDate || null,
    lastIncident: lastCountedIncident(monitor),
    monitoringSince: monitor.createDateTime || null,
    countedSince: uptimeStats[index]?.countedSince ?? null,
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

export async function handleUptime(request, env, context) {
  if (request.method !== "GET") return jsonResponse({ error: "Use GET." }, 405);
  const apiKey = env.UPTIMEROBOT_API_KEY;
  if (!apiKey) return jsonResponse({ error: "Uptime monitoring isn't configured yet." }, 503);
  return cachedJson({
    request,
    context,
    freshForMs: FRESH_FOR_MS,
    source: "UptimeRobot",
    load: async () => ({ monitors: await buildSnapshot(apiKey) }),
  });
}
