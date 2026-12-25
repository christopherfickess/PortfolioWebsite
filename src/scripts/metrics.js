// Shows each site's Cloudflare numbers. Every element with a data-metrics-url
// is filled from that address (see worker/metrics.js, which holds the token). Only runs on the Observability
// page. Under `npm run dev` there is no Worker, so it shows the same
// "not wired up" message as a missing token.

const hourText = (date) => date.toLocaleTimeString(undefined, { hour: "numeric" });
const requestsText = (count) => count.toLocaleString() + (count === 1 ? " request" : " requests");

function percentText(rate) {
  if (rate === null) return "–";
  if (rate > 0 && rate < 0.001) return "<0.1%";
  return (rate * 100).toFixed(1) + "%";
}

function cpuText(microseconds) {
  if (microseconds === null) return "–";
  if (microseconds < 1000) return Math.round(microseconds) + " µs";
  return (microseconds / 1000).toFixed(1) + " ms";
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function tile(label, value, note) {
  const card = element("div", "obs-metric-card");
  card.append(element("p", "obs-metric-label", label), element("p", "obs-metric-value", value), element("p", "obs-metric-note", note));
  return card;
}

// One bar per hour. The line above the chart names the busiest hour, or the
// hour being pointed at, tapped, or reached with the arrow keys.
function requestsCard(metrics, site) {
  const hours = metrics.hours.map((hour) => ({ start: new Date(hour.start), requests: hour.requests }));
  const busiest = hours.reduce((best, hour) => (hour.requests > best.requests ? hour : best));

  const card = element("div", "obs-metric-card obs-metric-requests");
  const head = element("div", "obs-metric-head");
  const total = element("div");
  total.append(element("p", "obs-metric-label", "Requests"), element("p", "obs-metric-value", metrics.requests.toLocaleString()));
  const readout = element("p", "obs-metric-readout");
  readout.setAttribute("aria-live", "polite");
  head.append(total, readout);

  const chart = element("div", "obs-metric-chart");
  chart.tabIndex = 0;
  chart.setAttribute("role", "group");
  chart.setAttribute("aria-label", site + ": requests per hour. Use the left and right arrow keys to read each hour.");
  const columns = hours.map((hour) => {
    const column = element("div", "obs-metric-column");
    if (hour.requests) {
      const bar = element("div", "obs-metric-bar");
      bar.style.height = (hour.requests / busiest.requests) * 100 + "%";
      column.append(bar);
    }
    return column;
  });
  chart.append(...columns);

  let selected = -1;
  function select(index) {
    columns[selected]?.classList.remove("is-selected");
    selected = index;
    columns[selected]?.classList.add("is-selected");
    const hour = hours[selected];
    if (hour) {
      const end = new Date(hour.start.getTime() + 3600000);
      readout.textContent = hourText(hour.start) + " to " + hourText(end) + ": " + requestsText(hour.requests);
    } else {
      readout.textContent = busiest.requests ? "Busiest hour: " + requestsText(busiest.requests) + " at " + hourText(busiest.start) : "";
    }
  }
  select(-1);
  columns.forEach((column, index) => column.addEventListener("pointerenter", () => select(index)));
  // A finger lifting also "leaves", so a tapped hour stays until focus moves on.
  chart.addEventListener("pointerleave", (event) => event.pointerType === "mouse" && select(-1));
  chart.addEventListener("blur", () => select(-1));
  chart.addEventListener("keydown", (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const from = selected < 0 && step < 0 ? hours.length : selected;
    select(Math.min(hours.length - 1, Math.max(0, from + step)));
  });

  const axis = element("div", "obs-metric-axis");
  axis.append(element("span", "", hourText(hours[0].start)), element("span", "", hourText(hours[hours.length / 2].start)), element("span", "", "Now"));

  card.append(head, chart, axis);
  return card;
}

function render(container, metrics) {
  const grid = element("div", "obs-metric-grid");
  grid.append(
    requestsCard(metrics, container.dataset.metricsSite),
    tile("Error rate", percentText(metrics.errorRate), "Requests where the code failed"),
    tile("CPU time, typical", cpuText(metrics.cpuMicroseconds.p50), "Half of requests need less"),
    tile("CPU time, slowest 1%", cpuText(metrics.cpuMicroseconds.p99), "99% of requests need less")
  );
  const updated = new Date(metrics.fetchedAt).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  container.replaceChildren(grid, element("p", "obs-metric-updated", "Last 24 hours, as of " + updated + "."));
}

async function loadMetrics(container) {
  const showMessage = (text) => container.replaceChildren(element("p", "obs-empty", text));
  try {
    const response = await fetch(container.dataset.metricsUrl);
    const isJson = (response.headers.get("content-type") || "").includes("application/json");
    if (!isJson || response.status === 503) {
      showMessage("Not wired up yet - this section is ready to go the moment its analytics token is in place.");
      return;
    }
    if (!response.ok) throw new Error("metrics " + response.status);
    render(container, await response.json());
  } catch (error) {
    showMessage("Couldn't load Cloudflare's numbers right now. Try again shortly.");
  }
}

document.querySelectorAll("[data-metrics-url]").forEach(loadMetrics);
