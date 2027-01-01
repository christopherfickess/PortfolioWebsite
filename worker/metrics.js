// GET /api/metrics: the last 24 hours of this site's Worker, for the
// Observability page. The paths below it do the same for my other sites, whose
// Workers are in the same Cloudflare account. The browser calls this instead of
// Cloudflare, so the token (the CLOUDFLARE_ANALYTICS_TOKEN secret, which can
// only read analytics) stays on the server, and only the numbers the page shows
// are sent back.
//
// Cloudflare counts a request here only when it runs the Worker. Images and other
// plain files are served without it, and so are pages, except the shop's home and
// product pages. So this is not a visitor count.
//
// Docs: https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/
import { cachedJson, jsonResponse } from "./cached-json.js";

// Path to Worker name. Only the Workers listed here can be looked up. Each path
// is cached on its own, so one site's failed lookup doesn't affect the others.
const WORKERS = new Map([
  ["/api/metrics", "portfoliowebsite"], // must match "name" in wrangler.jsonc
  ["/api/metrics/travel-advisor", "travel-advisor"], // "name" in Travel-Advisor-Web-Design's wrangler.jsonc
  ["/api/metrics/photography-studio", "photography-studio"], // "name" in Photography-Studio-Website's wrangler.jsonc
  ["/api/metrics/storefront", "storefront"], // "name" in Storefront-Website's wrangler.jsonc
]);
const FRESH_FOR_MS = 300000;
const HOUR_MS = 3600000;
const HOURS_SHOWN = 24;

// Percentiles can't be added up from hourly ones, so they are asked for separately.
const QUERY = `query WorkerMetrics($account: string!, $worker: string!, $from: Time!, $to: Time!) {
  viewer {
    accounts(filter: { accountTag: $account }) {
      hourly: workersInvocationsAdaptive(
        limit: 100
        filter: { scriptName: $worker, datetime_geq: $from, datetime_leq: $to }
        orderBy: [datetimeHour_ASC]
      ) {
        dimensions { datetimeHour }
        sum { requests errors }
      }
      overall: workersInvocationsAdaptive(
        limit: 1
        filter: { scriptName: $worker, datetime_geq: $from, datetime_leq: $to }
      ) {
        quantiles { cpuTimeP50 cpuTimeP99 }
      }
    }
  }
}`;

async function loadMetrics(token, accountId, worker) {
  const now = Date.now();
  // Whole hours, ending with the current one, so every bar but the last is complete.
  const firstHour = Math.floor(now / HOUR_MS) * HOUR_MS - (HOURS_SHOWN - 1) * HOUR_MS;

  const response = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      query: QUERY,
      variables: {
        account: accountId,
        worker,
        from: new Date(firstHour).toISOString(),
        to: new Date(now).toISOString(),
      },
    }),
  });
  if (!response.ok) throw new Error(`Cloudflare API ${response.status}`);
  // GraphQL reports problems, such as a token without access, in a 200 answer.
  const { data, errors } = await response.json();
  if (errors?.length) throw new Error(errors.map((error) => error.message).join("; "));
  const account = data?.viewer?.accounts?.[0];
  if (!account) throw new Error("The token can't see this account");

  // Cloudflare leaves out hours without requests.
  const byHour = new Map(account.hourly.map((row) => [Date.parse(row.dimensions.datetimeHour), row.sum]));
  const hours = Array.from({ length: HOURS_SHOWN }, (_, index) => {
    const start = firstHour + index * HOUR_MS;
    return { start: new Date(start).toISOString(), requests: byHour.get(start)?.requests ?? 0 };
  });
  const requests = hours.reduce((total, hour) => total + hour.requests, 0);
  const failed = account.hourly.reduce((total, row) => total + row.sum.errors, 0);
  const cpu = requests ? account.overall[0]?.quantiles : null;

  return {
    hours,
    requests,
    errorRate: requests ? failed / requests : null,
    cpuMicroseconds: { p50: cpu?.cpuTimeP50 ?? null, p99: cpu?.cpuTimeP99 ?? null },
  };
}

export async function handleMetrics(request, env, context) {
  const worker = WORKERS.get(new URL(request.url).pathname);
  if (!worker) return jsonResponse({ error: "Not found" }, 404);
  if (request.method !== "GET") return jsonResponse({ error: "Use GET." }, 405);
  const { CLOUDFLARE_ANALYTICS_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId } = env;
  if (!token || !accountId) return jsonResponse({ error: "Metrics aren't configured yet." }, 503);
  return cachedJson({
    request,
    context,
    freshForMs: FRESH_FOR_MS,
    source: "Cloudflare",
    load: () => loadMetrics(token, accountId, worker),
  });
}
