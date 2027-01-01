/* MiFTA: Michigan Flock Transparency Archive.
   Every chart is hand-rolled inline SVG: no chart library, no CDN, so this
   ports to a Worker or a Blotter page unchanged. Data comes from flock-data.js
   (or flock.json), which the build step produces. */

const NS = "http://www.w3.org/2000/svg";
const tip = document.getElementById("tip");

const el = (name, attrs = {}, text) => {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (text != null) n.textContent = text;
  return n;
};
const fmt = (n) => (n == null ? "not shown" : n.toLocaleString("en-US"));
const cssvar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

/* A rectangle with its data end rounded, baseline end square. */
/* Numbers in prose. The roster is not fixed, so nothing is typed as a word. */
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const words = (n) => {
  if (n == null || n < 0 || n >= 100 || n !== Math.floor(n)) return fmt(n);
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
};
const Words = (n) => { const w = words(n); return w.charAt(0).toUpperCase() + w.slice(1); };
const listOf = (arr) => (arr.length <= 1 ? arr.join("") : `${arr.slice(0, -1).join(", ")} and ${arr[arr.length - 1]}`);
/* A count of departments in prose, written from the list it counts so the
   number and the names cannot drift apart. The number is a button: a mouse
   over it shows the names, and a click, tap or Enter writes them in after it.
   form turns the length into its words (words, Words or fmt). */
const named = (names, form = words) => (!names.length ? form(0) :
  `<button type="button" class="named" aria-expanded="false" data-names="${esc(JSON.stringify(names))}">${form(names.length)}</button>`);
const shortName = (name) => name.replace(/ (PD|DPS|Sheriff's Office)$/, "");
// "Number of LPR and other cameras." is a different count from "LPR cameras
// only", and the three words are the whole difference, so they are bolded
// wherever a caption is quoted.
const boldOther = (text) => esc(text).replace(/and other cameras/i, (m) => `<b>${m}</b>`);
const plural = (n, one, many) => (n === 1 ? one : (many || `${one}s`));

/* A section's finding leads with the point in a sentence or two. The
   supporting numbers, the method and who was left out go behind "More
   detail", so nothing is dropped and nothing has to be read to get the
   point. Some findings redraw when a chip is pressed; the fold keeps its
   open state across a redraw. */
function finding(id, lead, more) {
  const p = document.getElementById(id);
  p.innerHTML = lead;
  let det = p.nextElementSibling && p.nextElementSibling.classList.contains("finding-more") ? p.nextElementSibling : null;
  if (!more) { if (det) det.remove(); return; }
  if (!det) {
    det = document.createElement("details");
    det.className = "finding-more";
    p.insertAdjacentElement("afterend", det);
  }
  const open = det.open;
  det.innerHTML = `<summary>More detail</summary><p>${more}</p>`;
  det.open = open;
}
/* A long note keeps its heading and first paragraph in view and folds the
   rest the same way. */
function foldCallout(id) {
  const box = document.getElementById(id);
  if (!box || box.hidden) return;
  const kids = [...box.children];
  const firstP = kids.findIndex((k) => k.tagName === "P");
  const rest = kids.slice(firstP + 1);
  if (firstP < 0 || !rest.length) return;
  const det = document.createElement("details");
  det.className = "finding-more";
  det.innerHTML = `<summary>Read the rest</summary>`;
  rest.forEach((k) => det.appendChild(k));
  box.appendChild(det);
}

/* Color on the organization maps says how many of our counties can reach
   an organization. That is a magnitude, so it takes the sequential ramp,
   and it belongs to the entity: a filter never repaints a dot. */
function countyBuckets(d) {
  const keys = d.org_map.county_keys;
  const n = keys.length;
  const pop = (c) => { let k = 0; for (let i = 0; i < n; i += 1) if ((c >> i) & 1) k += 1; return k; };
  const step = (k) => RAMP[Math.max(1, Math.min(RAMP.length - 1,
    n <= 1 ? RAMP.length - 1 : Math.round(1 + ((k - 1) * (RAMP.length - 2)) / (n - 1))))];
  const names = (c) => keys.filter((key, i) => (c >> i) & 1).map((key) => d.counties.find((x) => x.key === key).name);
  const label = (k) => (k === n && n > 1 ? `Reached from all ${words(n)} counties` : `Reached from ${words(k)} ${plural(k, "county", "counties")}`);
  return {
    n, pop, names,
    css: (c) => step(pop(c)),
    label: (c) => label(pop(c)),
    legend: Array.from({ length: n }, (_, i) => ({ k: i + 1, css: step(i + 1), label: label(i + 1) })),
  };
}

/* The county filters open on the largest operation, the first county in the
   page's own order (Kent today), the same rule the headline follows. A
   section whose chips exclude that county falls back to all of them. */
function defaultCounty(d, eligible) {
  const first = d.counties[0];
  return first && (!eligible || eligible(first)) ? first.key : "all";
}

/* Freshness, per department: when this archive last read the portal, how far
   that trails the newest capture of any portal, and the date the portal
   itself printed. Rendered the same way wherever a department is named. */
// Dates read month first, spelled out: "August 8", "October 24, 2026".
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthYear = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}` : "");
const dayLabel = (iso) => (iso ? `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}` : "never");
function freshness(d, a) {
  if (!a.captured_at) return { text: "never captured", short: "never captured", stale: true };
  const cap = a.captured_at.slice(0, 10);
  const portal = a.portal_updated ? `, portal dated ${dayLabel(a.portal_updated)}` : "";
  return {
    text: `read ${dayLabel(cap)} ${a.captured_at.slice(11, 16)} UTC${portal}`, // leak-linter:allow (capture stamp, not a schedule)
    short: a.stalled ? `no new data since ${capDay(a)}`
      : cityFile(a) ? `read ${dayLabel(cap)} &middot; city file through ${dayLabel(cityFile(a).through)}${a.days_behind > 1 ? ` &middot; ${a.days_behind} days behind` : ""}`
      : `read ${dayLabel(cap)} &middot; last new search ${a.last_new_day ? dayLabel(a.last_new_day) : "never"}`,
    stale: a.stalled,
  };
}

/* A search audit the department does not inline on its portal but posts as a
   file elsewhere (Holland's, since 24 September 2026, from the City of
   Holland, one file a month). The build sets audit_source for it and dates
   the last day the file covers. A read of such a department can be days newer
   than its data, so every surface that names its freshness says both. */
const cityFile = (a) => (a.audit_source && a.audit_source.kind === "city_file" ? a.audit_source : null);
function cityFileText(a) {
  const s = cityFile(a), n = a.days_behind;
  return `<b>${esc(a.name)}</b>&rsquo;s search audit is a file its city posts once a month, `
    + `not the rolling thirty-day list Flock&rsquo;s portals show natively. The latest file covers searches through ${dayLabel(s.through)}`
    + (n > 1 ? `, so the archive counts it ${n} days behind` : "") + `. `
    + `Searches after that are not published yet, so the charts leave them as a gap and do not count them as quiet days.`
    + (s.url ? ` <a href="${esc(s.url)}" rel="noopener">Open the city&rsquo;s file</a>.` : "");
}

/* A written policy a portal links as a separate file, recorded by hand at
   build time, and the one rule in it the archive can test: the states an
   outside agency may sit in, against the last sharing list the portal
   published. The list can predate the policy on file, so the sentence says
   which came first and never calls it a breach. */
const linkedPolicy = (d, slug) => (d.linked_policies || []).find((p) => p.slug === slug) || null;
function policyListText(d, p, withRule = true) {
  const asOf = p.list_as_of.slice(0, 10);
  const inside = p.listed - p.outside.length - p.unplaced.length;
  const where = [...new Set(p.outside.map((o) => o.state))].sort();
  return (withRule ? `${esc(p.name)}&rsquo;s written policy lets an outside agency search its cameras only with command approval, `
    + `and only a law enforcement agency in ${esc(listOf(p.share_states))}. ` : "")
    + `The last sharing list its portal published, on ${dayLabel(asOf)}, ${asOf.slice(0, 4)}, named ${fmt(p.listed)} outside organizations. `
    + `Of those, ${fmt(inside)} sit in the ${words(p.share_states.length)} states`
    + (p.outside.length ? ` and ${words(p.outside.length)} in ${esc(listOf(where))}: ${esc(listOf(p.outside.map((o) => o.name)))}` : "")
    + `.`
    + (p.unplaced.length ? ` The archive could not place ${p.unplaced.length === 1 ? "one" : words(p.unplaced.length)} in any state: ${esc(listOf(p.unplaced))}.` : "")
    + (asOf < p.posted
      ? ` That list is older than the policy on file, posted ${dayLabel(p.posted)}, ${p.posted.slice(0, 4)}, so this sets the last list beside the current rule; it does not show a rule was broken.`
      : ` This sets two of the department&rsquo;s own statements side by side; it does not show a rule was broken.`);
}

/* A department's searches over the last thirty days: its portal's own
   rolling count from the latest read (the last series entry). For every
   department reading its audit natively this equals the archive's rows still
   on the live portal. A search tile under another heading than the rest
   (Holland's reads "Plates searched") is returned with that heading, so no
   surface passes it off as the same count. The card and the county rows
   both read it here. */
function recentSearches(d, a) {
  const n = a.series.length ? a.series[a.series.length - 1].searches : null;
  const r = d.transparency.relabeled.find((x) => x.slug === a.slug && x.tile === "search");
  return { n, heading: r ? r.reads.split(":")[0] : null };
}

/* A department more than a day behind the newest read has stalled. The build
   decides that (a.stalled) and dates it, and every surface that mentions such
   a department says the same thing, through capDay and stalledText. The text
   says when the first and last good reads were and never guesses why the
   reads stopped returning data, since nothing in the archive can say. */
/* The day the pages were last rebuilt, in Michigan time, so an evening
   rebuild never reads as the next day. The timeline carries the same rule. */
function refreshedLabel(iso) {
  const day = new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Detroit" });
  return `Last refreshed: ${dayLabel(day)}, ${day.slice(0, 4)}`;
}

const capDay = (a) => (a.captured_day ? dayLabel(a.captured_day) : "never");
function stalledText(a) {
  const dropped = a.dropped || [];
  return `<b>${esc(a.name)}</b> is ${a.on_daily_read ? "still read every day" : "no longer read every day"}, `
    + `but no read since ${capDay(a)} has returned any data. `
    + `The archive first captured its portal on ${dayLabel(a.first_read_day)}, taking in ${fmt(a.first_capture_rows)} `
    + `${plural(a.first_capture_rows, "search", "searches")}${a.search_days ? ` going back to ${dayLabel(a.search_days[0])}` : ""}, `
    + `and kept capturing it until ${capDay(a)}. Everything this page shows for ${esc(a.name)} stops there.`
    + (dropped.length
      ? ` Before that, on ${dayLabel(dropped[0].since.slice(0, 10))}, its portal was rebuilt and stopped publishing `
        + `${esc(listOf(dropped.map((x) => x.label.toLowerCase())))}; the lists shown for it are the last ones it published, `
        + `on ${dayLabel(dropped[0].last.slice(0, 10))}.`
      : "")
    + (a.portal_url ? ` <a href="${esc(a.portal_url)}" rel="noopener">Open its portal</a> to see what it shows today.` : "");
}

/* Opens a department's card in the profile panel. Assigned by profilePanel
   once it exists; the county band's department names call it. */
let openProfile = () => {};

/* Phone layout. Below 700px a chart is drawn at the column's own width, not
   at its desktop width and shrunk, so its text keeps its size and nothing
   scrolls sideways. Decided once at load: a chart drawn narrow still fits
   when the phone turns, and the CSS scales any leftover down rather than
   letting it scroll. */
const PHONE = window.matchMedia("(max-width: 700px)").matches;
let colW = 0;
function chartW(full) {
  if (!PHONE) return full;
  if (!colW) {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:var(--gutter)";
    document.body.appendChild(probe);
    const g = probe.getBoundingClientRect().width;
    probe.remove();
    colW = Math.floor(document.documentElement.clientWidth - 2 * g);
  }
  return Math.min(full, colW);
}

/* A table reads as one card per row on a phone: each cell carries its
   column's heading, which the CSS shows beside the value. Tables are rebuilt
   on every filter change, so they are relabeled whenever they change. */
function labelCells(t) {
  const head = t.tHead && t.tHead.rows.length ? t.tHead.rows[t.tHead.rows.length - 1] : null;
  if (!head) return;
  const names = [];
  [...head.cells].forEach((th) => { for (let k = 0; k < (th.colSpan || 1); k += 1) names.push(th.textContent.trim()); });
  [...t.tBodies].forEach((tb) => [...tb.rows].forEach((tr) => {
    let i = 0;
    [...tr.cells].forEach((td) => {
      if ((td.colSpan || 1) === 1 && names[i] && !td.hasAttribute("data-label")) td.setAttribute("data-label", names[i]);
      i += td.colSpan || 1;
    });
  }));
}
function watchTables() {
  let queued = false;
  const run = () => { queued = false; document.querySelectorAll("table").forEach(labelCells); };
  run();
  // The tooltip is rewritten on every pointer move; that is not a table.
  const tipBox = document.getElementById("tip");
  new MutationObserver((records) => {
    if (queued || records.every((r) => tipBox && tipBox.contains(r.target))) return;
    queued = true; queueMicrotask(run);
  }).observe(document.body, { childList: true, subtree: true });
}

function bar(x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w));
  if (w <= 0) return el("path", { d: "" });
  return el("path", {
    d: `M${x},${y} H${x + w - rr} a${rr},${rr} 0 0 1 ${rr},${rr} V${y + h - rr} `
      + `a${rr},${rr} 0 0 1 ${-rr},${rr} H${x} Z`,
  });
}

/* A count printed inside its own bar when the bar is wide enough to hold it.
   True when it was drawn, so the caller can print it elsewhere when not. */
function inBar(svg, cx, cy, width, v, ink = "--ground") {
  const label = typeof v === "number" ? fmt(v) : v;
  if (width < label.length * 7 + 8) return false;
  svg.appendChild(el("text", {
    x: cx, y: cy + 4, "text-anchor": "middle", "font-size": 11, "pointer-events": "none", fill: cssvar(ink),
  }, label));
  return true;
}

/* A mark's details. A mouse shows them while it is over the mark. A finger
   has no "over", so a tap opens them beside it, outlines the mark, and they
   stay, scrolling with the page, until a tap elsewhere. html may be a function
   of the event, for a chart that answers wherever it is pointed at; one that
   returns nothing shows nothing. A control with a job of its own passes
   { tap: false }, so a tap does that job and opens nothing over it. */
let pinned = null;
let byMouse = true;
function placeTip(e) {
  const r = tip.getBoundingClientRect();
  const W = document.documentElement.clientWidth, H = window.innerHeight;
  if (tip.classList.contains("pinned")) {
    // In page coordinates, centered under the finger, above it near the foot.
    const x = Math.max(8, Math.min(e.clientX - r.width / 2, W - r.width - 8));
    const y = e.clientY + 18 + r.height > H - 8 ? Math.max(8, e.clientY - r.height - 18) : e.clientY + 18;
    tip.style.left = `${x + window.scrollX}px`;
    tip.style.top = `${y + window.scrollY}px`;
    return;
  }
  const pad = 14;
  let x = e.clientX + pad, y = e.clientY + pad;
  if (x + r.width > W - 8) x = e.clientX - r.width - pad;
  if (y + r.height > H - 8) y = e.clientY - r.height - pad;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}
function clearTip() {
  tip.classList.remove("on", "pinned");
  if (!pinned) return;
  const node = pinned;
  pinned = null;
  node.classList.remove("tipped");
  node.dispatchEvent(new Event("tipoff"));
}
function showTip(text, e) {
  tip.innerHTML = text;
  tip.classList.toggle("on", !!text);
  if (text) placeTip(e);
}
document.addEventListener("pointerdown", (e) => { byMouse = e.pointerType === "mouse"; }, true);
// A finger lifted after a tap closes what is open, before the click that may
// open the next one. A finger that scrolled ends in a cancel, not here, and an
// iPhone sends no click for a tap on plain text, so neither is asked for one.
document.addEventListener("pointerup", () => { if (pinned) clearTip(); }, true);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pinned) clearTip(); });

function hover(node, html, { tap = true } = {}) {
  const text = (e) => (typeof html === "function" ? html(e) : html);
  node.style.cursor = "default";
  node.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "touch") return;
    clearTip();
    showTip(text(e), e);
  });
  node.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch" || pinned) return;
    if (typeof html === "function") showTip(html(e), e); else placeTip(e);
  });
  node.addEventListener("pointerleave", (e) => { if (e.pointerType !== "touch" && !pinned) clearTip(); });
  if (!tap) return;
  node.addEventListener("click", (e) => {
    if (byMouse) return;
    const t = text(e);
    if (!t) return;
    clearTip();
    pinned = node;
    if (typeof html !== "function") node.classList.add("tipped");
    tip.classList.add("pinned");
    showTip(t, e);
  });
}

/* On a phone a bar can be thinner than a fingertip, so its whole row answers
   a tap, and says what every part of the bar is. Drawn over the row last. */
function rowTap(svg, x, y, width, height, html) {
  if (!PHONE) return;
  const hit = el("rect", { x, y, width, height, fill: "transparent", class: "row-tap" });
  hover(hit, html);
  svg.appendChild(hit);
}
// One part of a bar in a row's details: its color, then what it counts.
const part = (color, text) => `<br><span style="color:${cssvar(color)}">&#9632;</span> ${text}`;

/* One listener for every count named() writes, so a section that redraws its
   prose keeps them working. */
(() => {
  const target = (e) => (e.target.closest ? e.target.closest("button.named") : null);
  const names = (b) => JSON.parse(b.dataset.names);
  document.addEventListener("pointerover", (e) => {
    const b = target(e);
    if (!b || e.pointerType === "touch" || b.getAttribute("aria-expanded") === "true") return;
    clearTip();
    showTip(names(b).map(esc).join("<br>") + `<br><span class="k">Click to list them here</span>`, e);
  });
  document.addEventListener("pointermove", (e) => { if (target(e) && !pinned && tip.classList.contains("on")) placeTip(e); });
  document.addEventListener("pointerout", (e) => {
    const b = target(e);
    if (b && !b.contains(e.relatedTarget)) tip.classList.remove("on");
  });
  document.addEventListener("click", (e) => {
    const b = target(e);
    if (!b) return;
    const open = b.getAttribute("aria-expanded") === "true";
    const next = b.nextElementSibling;
    if (open) {
      if (next && next.classList.contains("named-list")) next.remove();
    } else {
      const span = document.createElement("span");
      span.className = "named-list";
      span.textContent = ` (${listOf(names(b))})`;
      b.insertAdjacentElement("afterend", span);
    }
    b.setAttribute("aria-expanded", open ? "false" : "true");
    tip.classList.remove("on");
  });
})();

function table(rows, head) {
  const t = document.createElement("table");
  t.innerHTML = `<thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>`
    + `<tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</tbody>`;
  return t;
}

/* A chip row. onToggle receives the clicked value and returns the new
   pressed-set so the caller owns selection rules. */
function chips(host, label, items, isOn, onToggle) {
  const group = document.createElement("div");
  group.className = "ctl-group";
  if (label) {
    const l = document.createElement("span");
    l.className = "ctl-label";
    l.textContent = label;
    group.appendChild(l);
  }
  const render = () => {
    [...group.querySelectorAll(".chip")].forEach((c) => {
      const on = isOn(c.dataset.value);
      c.setAttribute("aria-pressed", on ? "true" : "false");
      c.style.setProperty("--swatch", on ? (c.dataset.swatch || cssvar("--series-1")) : "");
      if (on && c.dataset.swatch) c.style.color = c.dataset.swatch;
      else c.style.color = "";
    });
  };
  items.forEach((it) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `chip${it.strong ? " county" : ""}`;
    b.dataset.value = it.value;
    b.setAttribute("aria-pressed", "false");
    b.innerHTML = `${it.dot === false ? "" : "<i></i>"}<span>${esc(it.label)}</span>`;
    b.addEventListener("click", () => { onToggle(it.value); });
    group.appendChild(b);
  });
  host.appendChild(group);
  group.rerender = render;
  render();
  return group;
}

/* Schematic 51-tile US grid: [row, col]. Not geographic, but neighbors
   are neighbors. */
const GRID = {
  AK: [0, 0], ME: [0, 11],
  VT: [1, 10], NH: [1, 11],
  WA: [2, 1], ID: [2, 2], MT: [2, 3], ND: [2, 4], MN: [2, 5], WI: [2, 6],
  MI: [2, 7], NY: [2, 9], RI: [2, 10], MA: [2, 11],
  OR: [3, 1], NV: [3, 2], WY: [3, 3], SD: [3, 4], IA: [3, 5], IL: [3, 6],
  IN: [3, 7], OH: [3, 8], PA: [3, 9], NJ: [3, 10], CT: [3, 11],
  CA: [4, 1], UT: [4, 2], CO: [4, 3], NE: [4, 4], MO: [4, 5], KY: [4, 6],
  WV: [4, 7], VA: [4, 8], MD: [4, 9], DE: [4, 10],
  AZ: [5, 2], NM: [5, 3], KS: [5, 4], AR: [5, 5], TN: [5, 6], NC: [5, 7],
  SC: [5, 8], DC: [5, 9],
  OK: [6, 4], LA: [6, 5], MS: [6, 6], AL: [6, 7], GA: [6, 8],
  HI: [7, 0], TX: [7, 4], FL: [7, 9],
};

const RAMP = ["--ramp-0", "--ramp-1", "--ramp-2", "--ramp-3", "--ramp-4", "--ramp-5"];
const SERIES = ["--series-1", "--series-2", "--series-3"];
const MAX_COMPARE = SERIES.length;

/* Fixed breaks, so the legend is readable and switching counties cannot
   repaint a state into a different class for the same count. */
function rampStep(v) {
  if (!v) return cssvar(RAMP[0]);
  const breaks = [1, 10, 40, 100, 200];
  let i = 0;
  while (i < breaks.length && v >= breaks[i]) i += 1;
  return cssvar(RAMP[Math.min(i, RAMP.length - 1)]);
}

/* ------------------------------------------------------------------ */

function masthead(d) {
  const hl = d.headline, sc = d.scope;
  document.getElementById("headline").innerHTML =
    // The county name is joined with no-break spaces so a line never ends
    // between "Kent" and "County".
    `A plate read in ${esc(hl.county).replace(/ /g, "&nbsp;")} is searchable from <em>${fmt(hl.states)}</em> states.`;
  // The running total of searches the archive holds, under the headline. It
  // is dated from the oldest search (audit_from), never from the first read:
  // each portal's first read took in the thirty days it was still showing,
  // so about half the total predates the day the archive began, and "since
  // the archive began" over this figure would be false. The scope sentence
  // says "of those" because some known portals (Troy, Ferndale, Milan)
  // publish no search list and are not among sc.agencies. The statewide
  // count is a floor, counted at build time from the portals' own sharing
  // lists (scope.mi_agencies), hence "at least".
  document.getElementById("tally").innerHTML =
    `<span class="tally-lead">This site monitors every Michigan agency that subscribes to Flock and has made its transparency portal public. `
    + `Each portal names the agencies allowed to search its cameras and the agencies whose cameras it can search. `
    + `Those names add up to at least ${fmt(sc.mi_agencies)} Michigan agencies on Flock. `
    + `Of those, ${fmt(sc.agencies)} departments in ${fmt(sc.counties)} counties publish their searches.</span>`
    + `<span class="tally-num">${fmt(sc.searches)}</span>`
    + `<span class="tally-text">searches have been performed by officers across all tracked agencies since ${dayLabel(sc.audit_from)}, ${sc.audit_from.slice(0, 4)}.</span>`;
  // How this works. expired_rows counts archive rows absent from each
  // portal's latest live file (measured, not a 30-day cutoff).
  document.getElementById("about-text").innerHTML =
    `Each Flock portal only publishes the last ${fmt(sc.window_days)} days of data. We read every portal every day and keep every copy. `
    + `So far <b class="about-n">${fmt(sc.expired_rows)}</b> records have dropped off the portals and now take a FOIA request to get from the departments. `
    + `Every one is still here.`;
  const repo = esc(d.archive_repo);
  document.getElementById("about-links").insertAdjacentHTML("afterbegin",
    `<li><a href="${repo}">The archive on GitHub</a></li>`
    + `<li><a href="${repo}/tree/site">This page&rsquo;s source on GitHub</a></li>`);
}

function countyBand(d) {
  const host = document.getElementById("county-band");
  const byAgency = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  // The net change in each portal's own camera count over the last thirty
  // days, counted by the build. A county's is the sum of its departments'.
  const cc = d.camera_changes;
  const netOf = (slug) => cc.recent_net[slug] || 0;
  const signed = (n) => `${n > 0 ? "+" : "&minus;"}${fmt(Math.abs(n))}`;
  const delta = (n, key) => (!n ? "" : `<span class="cam-delta ${n > 0 ? "up" : "down"}" data-delta="${esc(key)}">${signed(n)}`
    + `<span class="vh"> in the last ${cc.recent_days} days</span></span>`);
  const movesOf = (slug) => cc.official.filter((o) => o.slug === slug && o.day > cc.recent_since)
    .map((o) => `${fmt(o.from)} to ${fmt(o.to)} on ${dayLabel(o.day)}`).join("<br>");
  const key = document.getElementById("cam-key");
  key.hidden = !Object.keys(cc.recent_net).length;
  key.innerHTML = `<span class="cam-delta up">+</span> or <span class="cam-delta down">&minus;</span> beside a camera count is how many were added or removed in the last ${cc.recent_days} days.`;
  d.counties.forEach((c) => {
    const countyNet = c.slugs.reduce((n, sl) => n + netOf(sl), 0);
    const div = document.createElement("div");
    div.className = "county-card reveal";
    // The departments inside the county, in the page order (searches, largest
    // first); each name opens that department's card in the panel below.
    // The camera count stands in its own column beside the name, in the
    // display face the county figures use, since it is the figure the
    // portals exist to publish; searches and sharing run underneath the name.
    // Searches are the two line items the department card leads with: the
    // portal's own last-thirty-days count and everything on record.
    // One line each, plain text: the columns are narrow, and every span in a
    // row is a block, so a nested marker would land on a line of its own.
    const recentLine = (a) => {
      const rs = recentSearches(d, a);
      if (rs.n == null) return "no thirty-day count";
      return `${fmt(rs.n)} ${plural(rs.n, "search", "searches")} in the last 30 days${rs.heading ? ", counted differently" : ""}`;
    };
    const rows = c.slugs.map((sl) => byAgency[sl]).filter(Boolean).map((a) =>
      `<li><div class="dept-main"><button type="button" class="dept-link" data-slug="${esc(a.slug)}">${esc(a.name)}</button>`
      + `<span class="dept-recent">${recentLine(a)}</span>`
      + `<span class="dept-kept">${fmt(a.searches)} ${plural(a.searches, "search", "searches")} on record</span>`
      + `<span>${a.had_out ? `${fmt(a.out_total)} can search it` : `<span class="muted">no sharing list</span>`}</span>`
      + `<span class="fresh${freshness(d, a).stale ? " stale" : ""}">${freshness(d, a).short}</span></div>`
      + `<div class="dept-cams"><b>${a.cameras == null ? "&ndash;" : fmt(a.cameras)}${delta(netOf(a.slug), a.slug)}</b><small>${a.cameras === 1 ? "camera" : "cameras"}</small></div></li>`).join("");
    div.innerHTML = `
      <h3>${esc(c.name)}</h3>
      <p class="sub">${fmt(c.cameras)} ${plural(c.cameras, "camera")}${delta(countyNet, `county:${c.key}`)} through ${c.agencies} ${plural(c.agencies, "department")}</p>
      <div class="county-figs">
        <div><span>${c.publish_out ? fmt(c.out_total) : "&ndash;"}</span><span>${c.publish_out ? "outside organizations can search its cameras" : "publishes no sharing list"}</span></div>
        <div><span>${c.publish_out ? c.out_states : "&ndash;"}</span><span>states they sit in</span></div>
        <div><span>${fmt(c.searches)}</span><span>searches its officers ran, in the archive</span></div>
        <div><span>${c.wide_pct}%</span><span>of searches reached past ${fmt(d.wide_reach_threshold)} camera networks</span></div>
      </div>
      <ul class="county-depts">${rows}</ul>`;
    div.querySelectorAll(".dept-link").forEach((btn) => {
      const a = byAgency[btn.dataset.slug];
      hover(btn, `<b>${esc(a.name)}</b><br><span class="k">${a.had_out ? `${fmt(a.out_total)} outside organizations in ${a.out_states} states can search its cameras` : "publishes no sharing list"}`
        + ` &middot; ${(() => { const rs = recentSearches(d, a); return rs.n == null ? "" : `${fmt(rs.n)} searches in the last 30 days${rs.heading ? ` (its portal&rsquo;s heading: ${esc(rs.heading)})` : ""}, `; })()}`
        + `${fmt(a.searches)} on record &middot; open its card</span>`, { tap: false });
      btn.addEventListener("click", () => {
        openProfile(a.slug);
        document.getElementById("profile").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    div.querySelectorAll(".cam-delta").forEach((node) => {
      const k = node.dataset.delta;
      hover(node, k.startsWith("county:")
        ? `<b>${esc(c.name)}</b><br>${c.slugs.filter(netOf).map((sl) => `${esc(byAgency[sl].name)} ${signed(netOf(sl))}`).join("<br>")}`
        : `<b>${esc(byAgency[k].name)}</b><br>cameras: ${movesOf(k)}`);
    });
    host.appendChild(div);
  });
}

/* Albers Equal Area Conic, the standard projection for the lower 48.
   Alaska and Hawaii are omitted: no organization in the archive is in
   either, so an inset would be two empty boxes. */
function albers(lat, lng) {
  const R = Math.PI / 180;
  const p1 = 29.5 * R, p2 = 45.5 * R, p0 = 37.5 * R, l0 = -96 * R;
  const n = (Math.sin(p1) + Math.sin(p2)) / 2;
  const C = Math.cos(p1) ** 2 + 2 * n * Math.sin(p1);
  const rho0 = Math.sqrt(C - 2 * n * Math.sin(p0)) / n;
  const theta = n * (lng * R - l0);
  const rho = Math.sqrt(C - 2 * n * Math.sin(lat * R)) / n;
  // Albers y grows northward; SVG y grows downward, so negate it here once
  // rather than in every caller.
  return [rho * Math.sin(theta), -(rho0 - rho * Math.cos(theta))];
}

/* 02 - every organization on a real map of the country */
function geoMap(d) {
  const om = d.org_map;
  const svg = document.getElementById("geomap");
  const W = 900, H = 560, PAD = 14;
  const keys = om.county_keys;
  const HOME = "MI";

  const B = countyBuckets(d);
  const bucketOf = (c) => ({ css: B.css(c), label: B.label(c) });

  // Project once, then fit the whole drawing to the viewBox.
  const rings = [];
  for (const [st, parts] of Object.entries(om.outlines)) {
    parts.forEach((ring) => rings.push({ st, pts: ring.map(([x, y]) => albers(y, x)) }));
  }
  const xs = rings.flatMap((r) => r.pts.map((p) => p[0]));
  const ys = rings.flatMap((r) => r.pts.map((p) => p[1]));
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const k = Math.min((W - PAD * 2) / (x1 - x0), (H - PAD * 2) / (y1 - y0));
  const ox = (W - (x1 - x0) * k) / 2 - x0 * k;
  const oy = (H - (y1 - y0) * k) / 2 - y0 * k;
  const project = (lat, lng) => {
    const [px, py] = albers(lat, lng);
    return [px * k + ox, py * k + oy];
  };

  const placed = om.entries.filter((e) => e.lat != null && e.h !== "none");
  let kind = "all";
  let county = defaultCounty(d, (c) => c.publish_out);
  let dept = "all";
  let selState = null;

  const deptBit = (slug) => 1 << om.agency_keys.indexOf(slug);
  const countyBit = (key) => 1 << keys.indexOf(key);

  const chosen = (e) => (kind === "all" || e.k === kind)
    && (county === "all" || (e.c & countyBit(county)) !== 0)
    && (dept === "all" || (e.a & deptBit(dept)) !== 0);
  const visible = () => placed.filter(chosen);

  /* The full list under the map answers to the same choices as the map. It
     also holds the organizations that could not be placed, each marked, since
     the map cannot show them. Up to 2,500 rows, so they are built only while
     the list is open. */
  const onMap = new Set(placed);
  const listHost = document.getElementById("tbl-orgs");
  const listBox = listHost.closest("details");
  const renderList = () => {
    if (!listBox.open) return;
    const rows = om.entries.filter((e) => chosen(e) && (!selState || e.s === selState));
    const off = rows.filter((e) => !onMap.has(e)).length;
    const scope = [
      dept !== "all" ? om.agency_names[dept]
        : county === "all" ? "all counties" : d.counties.find((c) => c.key === county).name,
      kind === "all" ? "" : om.kind_labels[kind] || kind,
      selState || "",
    ].filter(Boolean).join(", ");
    listHost.innerHTML = `<p class="hint">Showing ${fmt(rows.length)} of ${fmt(om.entries.length)} organizations (${esc(scope)})`
      + `${off ? `, ${fmt(off)} of them not on the map` : ""}. The list follows the choices made above the map.</p>`
      + (rows.length ? `<table><thead><tr><th>Organization</th><th>State</th><th>Kind</th><th>Can search the cameras of</th></tr></thead><tbody>${
        rows.map((e) => `<tr><td>${esc(e.n)}${onMap.has(e) ? "" : ` <span class="off-map">not on the map</span>`}</td>`
          + `<td>${e.s && e.s !== "FED" ? esc(e.s) : ""}</td>`
          + `<td>${esc(om.kind_labels[e.k] || e.k)}</td>`
          + `<td>${esc(om.agency_keys.filter((sl) => (e.a & deptBit(sl)) !== 0).map((sl) => om.agency_names[sl]).join(", "))}</td></tr>`).join("")
      }</tbody></table>` : "");
  };
  listBox.addEventListener("toggle", renderList);

  const panel = document.getElementById("geo-panel");
  const renderPanel = () => {
    const rows = visible().filter((e) => !selState || e.s === selState);
    const label = selState
      ? (om.outlines[selState] ? selState : selState)
      : "Every state";
    const byKind = {};
    rows.forEach((e) => { (byKind[e.k] ||= []).push(e); });
    const order = Object.keys(byKind).sort((a, b) => byKind[b].length - byKind[a].length);
    panel.innerHTML = `
      <h4 class="geo-panel-head">${selState ? esc(label) : "Every state"}</h4>
      <p class="geo-panel-sub">${fmt(rows.length)} organization${rows.length === 1 ? "" : "s"}`
      + `${dept === "all" ? "" : ` &middot; can search ${esc(om.agency_names[dept])}&rsquo;s cameras`}`
      + `${dept === "all" && county !== "all" ? ` &middot; ${esc(d.counties.find((c) => c.key === county).name)}` : ""}`
      + `${kind === "all" ? "" : ` &middot; ${esc(om.kind_labels[kind] || kind)}`}`
      + `${selState ? " &middot; click the state again to clear" : " &middot; click a state to narrow"}</p>`
      + (rows.length ? `<div class="geo-list">${order.map((kk) => `
          <div class="geo-kind"><h5>${esc(om.kind_labels[kk] || kk)} (${byKind[kk].length})</h5>
          ${byKind[kk].slice(0, 200).map((e) => `<div class="geo-item">
              <i style="background:${cssvar(bucketOf(e.c).css)}"></i>
              <span>${esc(e.n)}<span class="where"><br>${esc(e.p || "location not resolved")}${e.s ? `, ${esc(e.s)}` : ""}`
              + `${e.h.startsWith("county") ? " (placed at the middle of the county)" : e.h === "statewide" ? " (statewide)" : e.h === "state" ? " (matched only to its state)" : ""}</span></span>
            </div>`).join("")}
          ${byKind[kk].length > 200 ? `<div class="geo-item"><i></i><span class="where">and ${fmt(byKind[kk].length - 200)} more</span></div>` : ""}
          </div>`).join("")}</div>`
        : `<p class="geo-empty">No organizations match this filter here.</p>`);
    renderList();
  };

  // One listener for the life of the page; each redraw swaps what it answers.
  let mapTip = () => "";
  hover(svg, (ev) => mapTip(ev));

  const draw = () => {
    svg.textContent = "";
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.setAttribute("width", W);

    const shapes = el("g");
    for (const [st, parts] of Object.entries(om.outlines)) {
      const dPath = parts.map((ring) => ring.map(([lng, lat], i) => {
        const [px, py] = project(lat, lng);
        return `${i ? "L" : "M"}${px.toFixed(1)},${py.toFixed(1)}`;
      }).join(" ") + " Z").join(" ");
      const path = el("path", { d: dPath, class: `state${st === selState ? " sel" : ""}${st === HOME ? " home" : ""}` });
      path.dataset.st = st;
      path.addEventListener("click", () => {
        selState = selState === st ? null : st;
        draw();
        renderPanel();
      });
      shapes.appendChild(path);
    }
    svg.appendChild(shapes);

    const pts = visible().map((e) => ({ e, xy: project(e.lat, e.lng) }));
    const dots = el("g");
    // Draw the widely shared organizations first so the rarer, single-county
    // dots land on top of them.
    pts.sort((a, b) => B.pop(b.e.c) - B.pop(a.e.c)).forEach(({ e, xy }) => {
      dots.appendChild(el("circle", {
        cx: xy[0].toFixed(1), cy: xy[1].toFixed(1),
        r: e.h === "state" || e.h === "statewide" ? 2 : 3.1,
        class: "dot",
        fill: cssvar(bucketOf(e.c).css),
        stroke: cssvar("--ink-dim"), "stroke-width": 0.5,
        "fill-opacity": e.h === "state" ? 0.4 : 0.9,
      }));
    });
    svg.appendChild(dots);

    // One hit layer with a nearest-point lookup, rather than 1,600 rects.
    const hit = el("rect", { x: 0, y: 0, width: W, height: H, fill: "transparent" });
    hit.style.pointerEvents = "none";
    mapTip = (ev) => {
      const r = svg.getBoundingClientRect();
      const mx = ((ev.clientX - r.left) / r.width) * W;
      const my = ((ev.clientY - r.top) / r.height) * H;
      // Eight units around a pointer; around a finger, eighteen real pixels.
      let best = null, bestD = byMouse ? 64 : (18 * W / r.width) ** 2;
      pts.forEach((p) => {
        const dd = (p.xy[0] - mx) ** 2 + (p.xy[1] - my) ** 2;
        if (dd < bestD) { bestD = dd; best = p.e; }
      });
      if (!best) {
        const st = ev.target.dataset && ev.target.dataset.st;
        if (!st) return "";
        const n = visible().filter((e) => e.s === st).length;
        return `<b>${st}</b><br>${fmt(n)} organization${n === 1 ? "" : "s"}`
          + `${kind === "all" ? "" : ` of this kind`}${byMouse ? `<br><span class="k">click to list them</span>` : ""}`;
      }
      const near = pts.filter((p) => (p.xy[0] - mx) ** 2 + (p.xy[1] - my) ** 2 < 25).length;
      return `<b>${esc(best.n)}</b><br><span class="k">${esc(om.kind_labels[best.k] || best.k)}`
        + ` &middot; ${esc(best.p || "location not resolved")}${best.s ? `, ${esc(best.s)}` : ""}<br>`
        + `${esc(bucketOf(best.c).label)}: ${esc(B.names(best.c).join(", "))}`
        + `${near > 1 ? `<br>${near - 1} more agency${near - 1 === 1 ? "" : "s"} at this point` : ""}</span>`;
    };
    svg.appendChild(hit);
  };

  const host = document.getElementById("geo-controls");

  const countyCtl = chips(host, "1. Select a county", [
    { value: "all", label: "All counties", dot: false },
    ...d.counties.filter((c) => c.publish_out).map((c) => ({ value: c.key, label: c.name, dot: false, strong: true })),
  ], (v) => v === county, (v) => {
    county = v;
    // A department outside the chosen county can no longer apply.
    if (dept !== "all" && county !== "all" && om.agency_county[dept] !== county) dept = "all";
    countyCtl.rerender();
    buildDeptChips();
    kindCtl.rerender();
    draw();
    renderPanel();
  });

  const deptHost = document.createElement("div");
  deptHost.className = "ctl-group";
  host.appendChild(deptHost);
  let deptCtl = null;
  function buildDeptChips() {
    deptHost.textContent = "";
    const slugs = om.agency_keys.filter((sl) => county === "all" || om.agency_county[sl] === county);
    const items = [{ value: "all", label: "All departments", dot: false }].concat(
      slugs.map((sl) => {
        const n = placed.filter((e) => (e.a & deptBit(sl)) !== 0).length;
        return { value: sl, label: `${om.agency_names[sl]} (${fmt(n)})`, dot: false };
      }).sort((a, b) => a.label.localeCompare(b.label)));
    deptCtl = chips(deptHost, "2. Select a department to see who can search its cameras", items, (v) => v === dept, (v) => {
      dept = v;
      // Selecting a department implies its county; keep the two consistent.
      if (dept !== "all") {
        const own = om.agency_county[dept];
        if (county !== "all" && county !== own) county = own;
      }
      deptCtl.rerender();
      countyCtl.rerender();
      kindCtl.rerender();
      draw();
      renderPanel();
    });
  }

  const kindHost = document.createElement("div");
  kindHost.className = "ctl-group";
  host.appendChild(kindHost);
  const kindItems = [{ value: "all", label: "All kinds", dot: false }].concat(
    Object.entries(placed.reduce((m, e) => { m[e.k] = (m[e.k] || 0) + 1; return m; }, {}))
      .sort((a, b) => b[1] - a[1])
      .map(([k2, n]) => ({ value: k2, label: `${om.kind_labels[k2] || k2} (${fmt(n)})`, dot: false })));
  const kindCtl = chips(kindHost, "3. Narrow by kind of organization", kindItems,
    (v) => v === kind, (v) => { kind = v; kindCtl.rerender(); draw(); renderPanel(); });

  buildDeptChips();

  document.getElementById("geo-legend").innerHTML = B.legend.map((b) =>
    `<span><i style="background:var(${b.css});border-radius:50%"></i> ${b.label}</span>`).join("")
    + `<span><i style="background:var(--rule-bright);border-radius:50%"></i> smaller dot: placed to a state only</span>`;

  const small = (om.how_counts.state || 0) + (om.how_counts.statewide || 0);
  document.getElementById("geo-note").textContent =
    `Most dots sit at the middle of the organization\u2019s own city or county. The smaller ones sit at the middle of a state, `
    + `because the organization covers all of it or its name matched no city or county. Of all ${fmt(om.entries.length)} organizations, `
    + `${fmt(om.precise)} have a full-size dot, ${fmt(small)} a smaller one, and ${fmt(om.entries.length - placed.length)} `
    + `could not be placed. Those are not on the map; the list below marks them.`;

  draw();
  renderPanel();

  const sheriffs = placed.filter((e) => e.k === "sheriff").length;
  const police = placed.filter((e) => e.k === "police").length;
  const single = placed.filter((e) => B.pop(e.c) === 1);
  const singleBy = d.counties.map((c) => ({ c, rows: single.filter((e) => (e.c >> keys.indexOf(c.key)) & 1) }))
    .sort((a, b) => b.rows.length - a.rows.length);
  const spread = om.agency_keys.map((sl) => ({
    sl,
    n: placed.filter((e) => (e.a & deptBit(sl)) !== 0).length,
    states: new Set(placed.filter((e) => (e.a & deptBit(sl)) !== 0).map((e) => e.s)).size,
  })).sort((a, b) => b.n - a.n);
  /* Distance from the nearest county that can reach each precisely placed
     partner, measured from that county's centroid. A state centroid is not a
     place, so those are left out of the distribution. */
  const miles = (a, b) => {
    const R = 3958.8, r = Math.PI / 180;
    const h = Math.sin((b[0] - a[0]) * r / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a[1]) * r / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const centroid = Object.fromEntries(d.counties.map((c) => [c.key, [c.lat, c.lng]]));
  const nearest = (e) => Math.min(...keys.filter((key, i) => (e.c >> i) & 1).map((key) => miles(centroid[key], [e.lat, e.lng])));
  const precise = om.entries.filter((e) => e.lat != null && /^(place|county)/.test(e.h));
  const dists = precise.map(nearest).sort((a, b) => a - b);
  const q = (p) => Math.round(dists[Math.floor(p * (dists.length - 1))]);
  const within = (m) => dists.filter((x) => x <= m).length;
  const perDept = om.agency_keys.map((sl, i) => {
    const home = centroid[om.agency_county[sl]];
    const ds = precise.filter((e) => (e.a >> i) & 1).map((e) => miles(home, [e.lat, e.lng])).sort((a, b) => a - b);
    return { sl, n: ds.length, median: ds.length ? Math.round(ds[Math.floor(ds.length / 2)]) : null };
  }).filter((x) => x.median != null).sort((a, b) => b.median - a.median);

  const listed = spread.filter((x) => x.n > 0);
  const singleListed = singleBy.filter((x) => x.rows.length > 0);
  finding("find-geo",
    `Most of the organizations that can search these cameras are far away. The typical one is <b>${fmt(q(0.5))} miles</b> from the nearest county here; `
    + `${fmt(within(50))} are within fifty miles and ${fmt(dists.length - within(500))} are more than five hundred miles away. `
    , `Nearly all are local police: ${fmt(police)} city and town police departments and ${fmt(sheriffs)} county sheriffs. `
    + (listed.length > 1 ? `Reach differs widely by department: ${esc(om.agency_names[listed[0].sl])}&rsquo;s list covers <b>${fmt(listed[0].n)}</b> organizations in ${listed[0].states} states, `
      + `${esc(om.agency_names[listed[listed.length - 1].sl])}&rsquo;s covers ${fmt(listed[listed.length - 1].n)} in ${listed[listed.length - 1].states}. ` : "")
    + (singleListed.length ? `${fmt(single.length)} organizations can reach just one county here, ${fmt(singleListed[0].rows.length)} of them ${esc(singleListed[0].c.name)}. ` : ""));
}

/* 01 - tile grid map, filterable by county */
function mapChart(d) {
  // The tile map itself was retired with the tab layout (the dot map on the
  // same tab says the same thing); the state ranking and its finding stay.
  // Drawing continues into a detached element so nothing else changes.
  const svg = document.getElementById("map") || document.createElementNS(NS, "svg");
  /* A county with no published list has nothing to put on this map, so it
     gets no chip; the finding names it instead. */
  const silentC = d.counties.filter((c) => !c.publish_out);
  const scopes = [{ value: "all", label: "All counties" },
    ...d.counties.filter((c) => c.publish_out).map((c) => ({ value: c.key, label: c.name, strong: true }))];
  let scope = defaultCounty(d, (c) => c.publish_out);

  const countFor = (s) => (scope === "all" ? s.orgs : (s.by_county[scope] || 0));

  const draw = () => {
    svg.textContent = "";
    const cell = 46, gap = 6;
    const w = 12 * (cell + gap), h = 8 * (cell + gap);
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", w);
    const byCode = Object.fromEntries(d.states.map((s) => [s.code, s]));

    for (const [code, [r, c]] of Object.entries(GRID)) {
      const s = byCode[code];
      const n = s ? countFor(s) : 0;
      const x = c * (cell + gap), y = r * (cell + gap);
      const g = el("g");
      g.appendChild(el("rect", {
        x, y, width: cell, height: cell, rx: 4,
        fill: rampStep(n),
        stroke: code === "MI" ? cssvar("--series-2") : cssvar("--rule"),
        "stroke-width": code === "MI" ? 2 : 1,
      }));
      g.appendChild(el("text", {
        x: x + cell / 2, y: y + cell / 2 + 1,
        "text-anchor": "middle", "dominant-baseline": "middle",
        "font-size": 13, "font-weight": 500,
        fill: n >= 40 ? "#04141c" : cssvar(n ? "--ink-2" : "--ink-dim"),
      }, code));
      if (n) {
        g.appendChild(el("text", {
          x: x + cell / 2, y: y + cell - 6, "text-anchor": "middle",
          "font-size": 10.5, fill: n >= 40 ? "#04141c" : cssvar("--ink-2"),
        }, n));
      }
      const each = s
        ? d.counties.map((c2) => `${c2.name}: ${fmt(s.by_county[c2.key] || 0)}`).join("<br>")
        : "";
      hover(g, s && n
        ? `<b>${code}</b> &middot; ${fmt(n)} organization${n === 1 ? "" : "s"}<br><span class="k">${each}</span>`
        : `<b>${code}</b><br><span class="k">no organizations with access${s ? ` from ${scopes.find((x) => x.value === scope).label.toLowerCase()}` : ""}</span>`);
      svg.appendChild(g);
    }

    const ranked = d.states.map((s) => ({ ...s, n: countFor(s) }))
      .filter((s) => s.n > 0).sort((a, b) => b.n - a.n);
    const ranks = document.getElementById("ranks");
    const top = ranked.slice(0, 14);
    const rmax = top.length ? top[0].n : 1;
    ranks.innerHTML = top.map((s) => `<div class="rank-row${s.code === "MI" ? " mi" : ""}">
        <span>${s.code}</span>
        <span><span class="bar" style="width:${Math.max(2, (s.n / rmax) * 100)}%"></span></span>
        <span class="n">${fmt(s.n)}</span></div>`).join("");
    document.getElementById("rank-title").textContent =
      `Organizations that can search, by state${scope === "all" ? "" : ` (${scopes.find((x) => x.value === scope).label})`}`;

    const mi = ranked.find((s) => s.code === "MI");
    const total = scope === "all"
      ? d.orgs_total
      : d.counties.find((c) => c.key === scope).out_total;
    const away = total - (mi ? mi.n : 0);
    const topAway = ranked.find((s) => s.code !== "MI");
    const byStates = d.counties.filter((c) => c.publish_out).sort((a, b) => b.out_states - a.out_states);
    document.getElementById("find-reach").innerHTML = scope === "all"
      ? `Only <b>${fmt(mi.n)}</b> of the ${fmt(total)} organizations that can search these cameras are in Michigan; the most outside it are in ${esc(topAway ? topAway.code : "")}. `
        + `County by county it differs: ${esc(byStates[0].name)}&rsquo;s cameras can be searched from ${byStates[0].out_states} states, `
        + `${esc(byStates[byStates.length - 1].name)}&rsquo;s from ${byStates[byStates.length - 1].out_states}.`
        + (silentC.length ? ` ${esc(listOf(silentC.map((c) => c.name)))} ${plural(silentC.length, "has", "have")} no portal that publishes a sharing list, so ${plural(silentC.length, "it has", "they have")} no chip here.` : "")
      : `${esc(scopes.find((x) => x.value === scope).label)}&rsquo;s cameras can be searched by <b>${fmt(total)}</b> organizations in <b>${ranked.length}</b> states, `
        + `${fmt(away)} of them outside Michigan. ${fmt(d.counties.find((c) => c.key === scope).exclusive.count)} of them can search this county&rsquo;s cameras and no other county&rsquo;s here.`;
  };

  const ctl = chips(document.getElementById("map-controls"), "Select a county",
    scopes, (v) => v === scope, (v) => { scope = v; ctl.rerender(); draw(); });
  draw();

  const cols = d.counties.map((c) => c.name);
  document.getElementById("tbl-states").appendChild(
    table(d.states.map((s) => [s.code, fmt(s.orgs), ...d.counties.map((c) => fmt(s.by_county[c.key] || 0))]),
      ["State", "Combined", ...cols]));

  const scale = document.getElementById("map-scale") || document.createElement("div");
  const labels = ["0", "1–9", "10–39", "40–99", "100–199", "200+"];
  scale.innerHTML = `<span>Organizations</span>`
    + labels.map((l, i) => `<i style="background:var(${RAMP[i]})"></i><span>${l}</span>`).join("");
}

/* 02 - county comparison */
function countyTable(d) {
  const rows = [
    ["Departments with a portal", (c) => fmt(c.agencies)],
    ["Cameras", (c) => fmt(c.cameras)],
    ["Departments publishing a sharing list", (c) => `${fmt(c.publish_out)} of ${fmt(c.agencies)}`],
    ["Organizations that can query it", (c) => (c.publish_out ? fmt(c.out_total) : `<span class="muted">not published</span>`)],
    ["…of those, in Michigan", (c) => (c.publish_out ? fmt(c.out_mi) : "")],
    ["…outside Michigan", (c) => (c.publish_out ? fmt(c.out_away) : "")],
    ["States reached", (c) => (c.publish_out ? fmt(c.out_states) : "")],
    ["Federal organizations", (c) => (c.publish_out ? fmt(c.fed) : "")],
    ["Reachable from this county only", (c) => (c.publish_out ? fmt(c.exclusive.count) : "")],
    ["Organizations it receives from", (c) => (c.publish_in ? fmt(c.in_total) : `<span class="muted">not published</span>`)],
    ["Searches on record", (c) => fmt(c.searches)],
    ["…with no stated reason", (c) => fmt(c.no_reason)],
    ["Median networks per search", (c) => fmt(c.reach_median)],
    ["Share reaching 1,000+ networks", (c) => `${c.wide_pct}%`],
    ["Hotlist hits", (c) => fmt(c.hits)],
  ];
  const t = document.getElementById("county-table");
  t.innerHTML = `<thead><tr><th></th>${d.counties.map((c) => `<th>${esc(c.name)}</th>`).join("")}</tr></thead>`
    + `<tbody>${rows.map(([label, f]) => `<tr><td>${esc(label)}</td>`
      + d.counties.map((c) => `<td>${f(c)}</td>`).join("") + `</tr>`).join("")}</tbody>`;

  document.getElementById("county-h2").textContent = `${Words(d.counties.length)} counties, ${words(d.counties.length)} different operations`;
  const listed = d.counties.filter((c) => c.publish_out);
  const byStates = [...listed].sort((a, b) => b.out_states - a.out_states || b.out_total - a.out_total);
  const wide = [...d.counties].sort((a, b) => b.wide_pct - a.wide_pct);
  const singles = d.counties.filter((c) => c.agencies === 1);
  const silent = d.counties.filter((c) => !c.publish_out);
  const top = byStates[0], low = byStates[byStates.length - 1];
  document.getElementById("find-county").innerHTML =
    `${esc(top.name)} reaches <b>${top.out_states}</b> states through ${fmt(top.out_total)} organizations; `
    + `${esc(low.name)} reaches <b>${low.out_states}</b> through ${fmt(low.out_total)}. `
    + `Searches travel furthest from <b>${esc(wide[0].name)}</b>, where ${wide[0].wide_pct}% reach past ${fmt(d.wide_reach_threshold)} networks, `
    + `against ${wide[wide.length - 1].wide_pct}% in ${esc(wide[wide.length - 1].name)}. `
    + (silent.length ? `${esc(listOf(silent.map((c) => c.name)))} ${plural(silent.length, "has", "have")} no portal that publishes a sharing list, so ${plural(silent.length, "its", "their")} reach cannot be measured. ` : "")
    + (singles.length ? `${esc(listOf(singles.map((c) => c.name)))} ${plural(singles.length, "is", "are")} one department each today, so read ${plural(singles.length, "that column", "those columns")} as a department, not a county.` : "");
}

/* 03 - outbound sharing, grouped by county with a county union row */
function sharingChart(d) {
  const svg = document.getElementById("sharing-chart");
  // On a phone each name sits on its own line above its bar.
  // Every count is readable without a mouse. On a wide screen each stands in
  // its bar, and one too narrow for its number has it printed after the total.
  // A phone's bars hold almost none, so each row says both in a line of text.
  const rowH = 44, headH = 34, padL = PHONE ? 0 : 216, padR = PHONE ? 52 : 170, padT = 8, w = chartW(900);
  const groups = d.counties.map((c) => ({
    county: c,
    members: d.agencies.filter((a) => a.county_key === c.key)
      .sort((x, y) => y.out_total - x.out_total),
  }));
  const max = Math.max(...d.agencies.map((a) => a.out_total), ...d.counties.map((c) => c.out_total));
  const plot = w - padL - padR;
  const x = (v) => (v / max) * plot;

  let y = padT;
  groups.forEach((g) => {
    svg.appendChild(el("text", {
      x: 0, y: y + 16, "font-size": 11, "letter-spacing": "0.14em",
      fill: cssvar("--ink-dim"),
    }, g.county.name.toUpperCase()));
    svg.appendChild(el("line", {
      x1: 0, x2: w, y1: y + 24, y2: y + 24, stroke: cssvar("--rule"), "stroke-width": 1,
    }));
    y += headH;

    const drawRow = (label, sub, mi, away, total, isUnion) => {
      const bh = isUnion ? 22 : 20, top = y;
      if (PHONE) {
        svg.appendChild(el("text", { x: 0, y: y + 12, "font-size": 12.5, "font-weight": isUnion ? 500 : 400, fill: cssvar("--ink") }, label));
        if (sub) svg.appendChild(el("text", { x: 0, y: y + 27, "font-size": 11.5, fill: cssvar("--ink-2") }, sub));
        if (sub) y += 15;
        const split = el("text", { x: 0, y: y + 27, "font-size": 11.5, fill: cssvar("--ink-2"), class: "split" });
        split.appendChild(el("tspan", { fill: cssvar("--series-1") }, `${mi ? fmt(mi) : "None"} in Michigan`));
        split.appendChild(el("tspan", {}, " \u00b7 "));
        split.appendChild(el("tspan", { fill: cssvar("--series-2") }, `${away ? fmt(away) : "none"} outside`));
        svg.appendChild(split);
        y += 34;
      } else {
        svg.appendChild(el("text", {
          x: padL - 12, y: y + bh / 2 + 4, "text-anchor": "end",
          "font-size": 12.5, "font-weight": isUnion ? 500 : 400, fill: cssvar("--ink"),
        }, label));
        if (sub) {
          svg.appendChild(el("text", {
            x: padL - 12, y: y + bh / 2 + 19, "text-anchor": "end",
            "font-size": 11.5, fill: cssvar("--ink-2"),
          }, sub));
        }
      }
      const wMi = x(mi), wAway = x(away);
      const m = bar(padL, y, Math.max(wMi - (wAway ? 2 : 0), 0), bh, wAway ? 0 : 4);
      m.setAttribute("fill", cssvar("--series-1"));
      m.setAttribute("fill-opacity", isUnion ? 1 : 0.82);
      hover(m, `<b>${esc(label)}</b><br>${fmt(mi)} Michigan organizations`);
      svg.appendChild(m);
      const rest = [];
      if (!PHONE && !inBar(svg, padL + (wMi - (wAway ? 2 : 0)) / 2, y + bh / 2, wMi - (wAway ? 2 : 0), mi) && mi) {
        rest.push(away ? `${fmt(mi)} in Michigan` : "all in Michigan");
      }
      if (wAway > 0) {
        const aw = bar(padL + wMi, y, wAway, bh, 4);
        aw.setAttribute("fill", cssvar("--series-2"));
        aw.setAttribute("fill-opacity", isUnion ? 1 : 0.82);
        hover(aw, `<b>${esc(label)}</b><br>${fmt(away)} organizations outside Michigan`);
        svg.appendChild(aw);
        if (!PHONE && !inBar(svg, padL + wMi + wAway / 2, y + bh / 2, wAway, away)) rest.push(`${fmt(away)} outside Michigan`);
      }
      const end = el("text", {
        x: padL + Math.max(wMi + wAway, 2) + 10, y: y + bh / 2 + 4,
        "font-size": 12, "font-weight": 500, fill: cssvar("--ink"),
      }, fmt(total));
      rest.forEach((t) => end.appendChild(el("tspan", { "font-weight": 400, fill: cssvar("--ink-2") }, ` \u00b7 ${t}`)));
      svg.appendChild(end);
      rowTap(svg, 0, top, w, y + bh + 6 - top, `<b>${esc(label)}</b><br>${fmt(total)} organizations can search ${isUnion ? "at least one department&rsquo;s" : "its"} cameras`
        + part("--series-1", `${fmt(mi)} in Michigan`) + part("--series-2", `${fmt(away)} outside Michigan`));
      y += PHONE ? bh + 14 : rowH;
    };

    const silent = (name, why, bold) => {
      const wt = bold ? 500 : 400;
      if (PHONE) {
        svg.appendChild(el("text", { x: 0, y: y + 12, "font-size": 12.5, "font-weight": wt, fill: cssvar("--ink") }, name));
        svg.appendChild(el("text", { x: 0, y: y + 28, "font-size": 11.5, fill: cssvar("--ink-dim") }, why));
        y += 42;
        return;
      }
      svg.appendChild(el("text", { x: padL - 12, y: y + 14, "text-anchor": "end", "font-size": 12.5, "font-weight": wt, fill: cssvar("--ink") }, name));
      svg.appendChild(el("text", { x: padL, y: y + 14, "font-size": 11.5, fill: cssvar("--ink-dim") }, why));
      y += rowH;
    };
    g.members.forEach((a) => {
      if (a.had_out) { drawRow(a.name, "", a.out_mi, a.out_away, a.out_total, false); return; }
      // A portal with no list is silent, not empty: no bar, and it says so.
      silent(a.name, "publishes no sharing list", false);
    });
    const pub = g.members.filter((a) => a.had_out).length;
    if (pub) {
      drawRow(`${g.county.name} combined`, `${pub} of ${g.members.length} ${plural(g.members.length, "department")} ${plural(pub, "publishes", "publish")}`,
        g.county.out_mi, g.county.out_away, g.county.out_total, true);
    } else {
      silent(`${g.county.name} combined`, "no list to combine", true);
    }
    y += 6;
  });
  const h = y + 8;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);

  /* The contrast the data supports: inside the county with the most portals,
     the department keeping its list in Michigan against the one that does
     not, and how far the union sits above its largest member. */
  const big = [...groups].sort((a, b) => b.members.length - a.members.length)[0];
  const listed = big.members.filter((a) => a.had_out && a.out_total > 0);
  const local = [...listed].sort((a, b) => (a.out_away / a.out_total) - (b.out_away / b.out_total))[0];
  const open = [...listed].sort((a, b) => b.out_away - a.out_away)[0];
  const largest = [...listed].sort((a, b) => b.out_total - a.out_total)[0];
  finding("find-policy",
    `<b>${esc(local.name)}</b> lets ${fmt(local.out_total)} outside organizations search its cameras${local.out_away ? `, ${fmt(local.out_away)} of them outside Michigan` : ", all of them in Michigan"}. `
    + `<b>${esc(open.name)}</b>, in the same county with the same cameras from the same company, lets ${fmt(open.out_total)} search, ${fmt(open.out_away)} of them outside Michigan. `
    + `The difference is each department&rsquo;s own choice. `
    , `The ${named(listed.map((a) => a.name))} ${esc(big.county.name)} lists overlap heavily, so the county&rsquo;s combined list, ${fmt(big.county.out_total)}, is `
    + `${big.county.out_total - largest.out_total < largest.out_total * 0.1 ? "barely more than" : "set against"} ${esc(largest.name)}&rsquo;s own ${fmt(largest.out_total)}: `
    + `in practice, the most open department decides how widely the whole county can be searched.`);

  document.getElementById("tbl-sharing").appendChild(
    table([
      ...d.agencies.map((a) => [a.name, a.county, a.had_out ? fmt(a.out_total) : "not published", a.had_out ? fmt(a.out_mi) : "", a.had_out ? fmt(a.out_away) : "", a.had_out ? a.out_states : "", a.had_in ? fmt(a.in_total) : "not published"]),
      ...d.counties.map((c) => [`${c.name} combined`, c.name, fmt(c.out_total), fmt(c.out_mi), fmt(c.out_away), c.out_states, fmt(c.in_total)]),
    ], ["Department", "County", "Can search its cameras", "In Michigan", "Outside Michigan", "States", "Whose cameras it can search"]));
}

/* 04 - daily trends with a comparison selector */
function trendsChart(d) {
  const t = d.trends;
  const svg = document.getElementById("trend");
  const METRICS = [
    { value: "searches", label: "Searches per day", unit: "searches", int: true },
    { value: "reach_median", label: "Typical reach", unit: "networks", int: true },
    { value: "wide_pct", label: "Share reaching 1,000+", unit: "%", int: false },
  ];
  let metric = "searches";

  /* Color is held by the entity for as long as it stays selected, so
     deselecting one line never repaints the others. */
  const held = new Map();
  const take = (key) => {
    const used = new Set(held.values());
    const free = SERIES.find((s) => !used.has(s));
    if (free) held.set(key, free);
  };
  const selected = () => [...held.keys()];
  const byKey = Object.fromEntries(t.series.map((s) => [s.key, s]));
  /* A line covers only the days its own portal's file reached. Past that
     span a zero is a day nobody read, so it is drawn as a gap, never as a
     drop, and kept out of every per-day figure below. */
  const covers = (s, i) => !s.covered || (t.days[i] >= s.covered[0] && t.days[i] <= s.covered[1]);
  const span = (s) => {
    const idx = t.days.map((_, i) => i).filter((i) => covers(s, i));
    return [idx[0], idx[idx.length - 1]];
  };

  // Counties and departments are picked from rows of their own, and share the
  // one limit on how many lines can be compared.
  const countyItems = [
    { value: "all", label: "All counties", strong: true },
    ...t.series.filter((s) => s.kind === "county").map((s) => ({ value: s.key, label: s.name, strong: true })),
  ];
  const deptItems = t.series.filter((s) => s.kind === "agency").map((s) => ({ value: s.key, label: s.name }));

  const draw = () => {
    svg.textContent = "";
    const m = METRICS.find((x) => x.value === metric);
    const padL = PHONE ? 46 : 62, padR = PHONE ? 10 : 18, padT = 18, padB = 38, w = chartW(980), h = PHONE ? 260 : 340;
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", w);
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const n = t.days.length;
    const X = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

    const scaleFrom = held.size ? selected().map((k) => byKey[k]) : t.series;
    const values = scaleFrom.flatMap((s) => s[metric].filter((v, i) => covers(s, i))).filter((v) => v != null);
    const top = Math.max(...values, 1);
    const nice = metric === "wide_pct" ? 100 : Math.max(10, Math.ceil(top / 10) * 10);
    const Y = (v) => padT + plotH - (v / nice) * plotH;

    // Context lines are drawn from the same scale, so they must be clipped
    // rather than allowed to run off the top when a small source is selected.
    const clipId = "plot-clip";
    const defs = el("defs");
    const clip = el("clipPath", { id: clipId });
    clip.appendChild(el("rect", { x: padL, y: padT, width: plotW, height: plotH }));
    defs.appendChild(clip);
    svg.appendChild(defs);

    // gridlines
    for (let g = 0; g <= 4; g += 1) {
      const v = (nice / 4) * g;
      svg.appendChild(el("line", {
        x1: padL, x2: w - padR, y1: Y(v), y2: Y(v),
        stroke: cssvar("--rule"), "stroke-width": 1,
      }));
      svg.appendChild(el("text", {
        x: padL - 10, y: Y(v) + 4, "text-anchor": "end",
        "font-size": 10.5, fill: cssvar("--ink-dim"),
      }, m.unit === "%" ? `${v.toFixed(0)}%` : fmt(Math.round(v))));
    }

    // date axis, first of month plus every seventh day; a label that would
    // run into the one before it (on a phone, most of them) is dropped
    let labelEnd = -Infinity;
    t.days.forEach((day, i) => {
      const dd = day.slice(8);
      if (dd !== "01" && i % 7 !== 0) return;
      if (X(i) - 16 < labelEnd || X(i) + 16 > w) return;
      labelEnd = X(i) + 22;
      svg.appendChild(el("text", {
        x: X(i), y: h - padB + 18, "text-anchor": "middle",
        "font-size": 10.5, fill: cssvar("--ink-dim"),
      }, `${day.slice(5, 7)}/${dd}`));
    });

    // partial edges, marked rather than dropped
    [0, n - 1].forEach((i) => {
      svg.appendChild(el("rect", {
        x: i === 0 ? padL : X(i) - (plotW / (n - 1)) / 2,
        y: padT, width: (plotW / (n - 1)) / 2, height: plotH,
        fill: cssvar("--surface-1"), "fill-opacity": 0.75,
      }));
    });

    const path = (s, key) => {
      const pts = [];
      s[metric].forEach((v, i) => { if (v != null && covers(s, i)) pts.push([X(i), Y(v)]); });
      if (pts.length < 2) return null;
      return el("path", {
        d: pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "),
        fill: "none",
        stroke: key ? cssvar(key) : cssvar("--rule-bright"),
        "stroke-width": key ? 2 : 1,
        "stroke-opacity": key ? 1 : 0.55,
        "stroke-linejoin": "round", "stroke-linecap": "round",
      });
    };

    // context first, selected on top, everything clipped to the plot
    const layer = el("g", { "clip-path": `url(#${clipId})` });
    t.series.filter((s) => s.kind === "agency" && !held.has(s.key))
      .forEach((s) => { const p = path(s); if (p) layer.appendChild(p); });
    selected().forEach((k) => { const p = path(byKey[k], held.get(k)); if (p) layer.appendChild(p); });
    svg.appendChild(layer);

    // crosshair
    const cross = el("line", {
      y1: padT, y2: padT + plotH, stroke: cssvar("--ink-dim"),
      "stroke-width": 1, "stroke-dasharray": "3 3", opacity: 0,
    });
    svg.appendChild(cross);
    const hit = el("rect", { x: padL, y: padT, width: plotW, height: plotH, fill: "transparent" });
    ["pointerleave", "tipoff"].forEach((ev) => hit.addEventListener(ev, () => cross.setAttribute("opacity", 0)));
    hover(hit, (e) => {
      const rect = svg.getBoundingClientRect();
      const frac = ((e.clientX - rect.left) / rect.width) * w;
      const i = Math.max(0, Math.min(n - 1, Math.round(((frac - padL) / plotW) * (n - 1))));
      cross.setAttribute("x1", X(i));
      cross.setAttribute("x2", X(i));
      cross.setAttribute("opacity", 1);
      const edge = (i === 0 || i === n - 1)
        ? `<br><span class="k">partial day, not comparable</span>` : "";
      const lines = selected().map((k) => {
        const v = byKey[k][metric][i];
        return `<span style="color:${cssvar(held.get(k))}">&#9679;</span> ${esc(byKey[k].name)}: `
          + `<b>${!covers(byKey[k], i) ? "not read" : v == null ? "no searches" : m.int ? fmt(v) : `${v}%`}</b>`;
      }).join("<br>");
      return `<b>${t.days[i]}</b>${edge}<br>${lines || '<span class="k">nothing selected</span>'}`;
    });
    svg.appendChild(hit);
  };

  const metricCtl = chips(document.getElementById("trend-controls"), "1. Select what to count",
    METRICS.map((x) => ({ value: x.value, label: x.label, dot: false })),
    (v) => v === metric, (v) => { metric = v; metricCtl.rerender(); draw(); });

  // The chart opens with every line it can hold, so one more takes the place
  // of the one picked first; until 2026-12-21 the press did nothing.
  const groups = [];
  const paintChips = () => groups.forEach((g) => {
    g.querySelectorAll(".chip").forEach((c) => {
      c.dataset.swatch = held.has(c.dataset.value) ? cssvar(held.get(c.dataset.value)) : "";
    });
    g.rerender();
  });
  const toggle = (v) => {
    if (held.has(v)) held.delete(v);
    else {
      if (held.size >= MAX_COMPARE) held.delete(selected()[0]);
      take(v);
    }
    paintChips();
    draw();
  };
  const controls = document.getElementById("trend-controls");
  groups.push(chips(controls, "2. Compare counties", countyItems, (v) => held.has(v), toggle));
  groups.push(chips(controls, "3. And departments, three lines at most", deptItems, (v) => held.has(v), toggle));
  // Open on the first county's line and its two busiest departments, so the
  // chart says something before anyone touches it; still within the cap.
  const first = d.counties[0];
  if (first) {
    [`county:${first.key}`, ...first.slugs.slice(0, 2)].filter((k) => byKey[k]).slice(0, MAX_COMPARE).forEach(take);
  }
  paintChips();
  draw();

  // Late means first read after the first night of capture, not a line that
  // starts a day after Kent's, whose grafted history reaches one day further.
  const agencyOf = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const agencyLines = t.series.filter((s) => s.kind === "agency");
  const late = agencyLines.filter((s) => agencyOf[s.key] && agencyOf[s.key].first_read_day > d.scope.first_capture);
  const early = agencyLines.filter((s) => s.covered && s.covered[1] < t.days[t.days.length - 1]);
  document.getElementById("trend-note").textContent =
    `${t.days.length} days, from ${dayLabel(t.days[0])} to ${dayLabel(t.days[t.days.length - 1])}. `
    + `The first and last day are only partly covered, so they are drawn faded. `
    + `A line only covers the days its portal's file reached, so a line that starts late or stops early means the portal was not read then, not that nobody searched`
    + (late.length ? `: ${listOf(late.map((s) => s.name))} ${plural(late.length, "was", "were")} first read after ${dayLabel(d.scope.first_capture)}` : "")
    + (early.length ? `${late.length ? ", and" : ":"} ${listOf(early.map((s) => cityFile(agencyOf[s.key])
      ? `${s.name}'s line stops on ${dayLabel(s.covered[1])} because the City of Holland has not yet posted its file for the days after`
      : `${s.name}'s line stops on ${dayLabel(s.covered[1])} because no read since ${dayLabel(agencyOf[s.key].captured_day)} has returned data`))}` : "")
    + `.`;

  // small multiples, every source at a glance
  const host = document.getElementById("sparks");
  const agencySeries = t.series.filter((s) => s.kind === "agency");
  const peak = Math.max(...agencySeries.flatMap((s) => s.searches), 1);
  agencySeries.forEach((s) => {
    const div = document.createElement("div");
    div.className = "spark";
    const [i0, i1] = span(s);
    const covered = s.searches.slice(i0, i1 + 1);
    const total = covered.reduce((a, b) => a + b, 0);
    const active = covered.filter((v) => v > 0).length;
    div.innerHTML = `<h4>${esc(s.name)}</h4>
      <div class="meta">${fmt(total)} searches &middot; some on ${active} of the ${covered.length} days covered</div>`;
    const sw = 210, sh = 48;
    // Stretched to the card, which is wider or narrower than this by the row.
    const sp = el("svg", { viewBox: `0 0 ${sw} ${sh}`, width: "100%", height: sh, preserveAspectRatio: "none",
      role: "img", "aria-label": `${s.name} daily searches` });
    const SX = (i) => (i / (t.days.length - 1)) * sw;
    const SY = (v) => sh - 3 - (v / peak) * (sh - 8);
    const pts = covered.map((v, j) => `${j ? "L" : "M"}${SX(i0 + j).toFixed(1)},${SY(v).toFixed(1)}`).join(" ");
    sp.appendChild(el("path", {
      d: `${pts} L${SX(i1).toFixed(1)},${sh} L${SX(i0).toFixed(1)},${sh} Z`,
      fill: cssvar("--series-1"), "fill-opacity": 0.13, stroke: "none",
    }));
    sp.appendChild(el("path", {
      d: pts, fill: "none", stroke: cssvar("--series-1"),
      "stroke-width": 1.5, "stroke-linejoin": "round", "vector-effect": "non-scaling-stroke",
    }));
    div.appendChild(sp);
    hover(div, `<b>${esc(s.name)}</b><br>${fmt(total)} searches over the ${covered.length} days read, ${t.days[i0]} to ${t.days[i1]}<br>`
      + `<span class="k">busiest day ${fmt(Math.max(...s.searches))} &middot; all sparklines share one scale</span>`);
    host.appendChild(div);
  });

  // A claim the data can support: which source swings hardest day to day.
  const rank = agencySeries
    .filter((s) => s.searches.reduce((a, b) => a + b, 0) > 200)
    .map((s) => {
      // The covered days without their two partial edges.
      const [i0, i1] = span(s);
      const v = s.searches.slice(i0 + 1, i1);
      const mean = v.reduce((a, b) => a + b, 0) / v.length;
      const sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
      return { name: s.name, cv: sd / mean, mean };
    }).sort((a, b) => b.cv - a.cv);
  const vol = agencySeries.map((s) => ({ name: s.name, n: s.searches.reduce((a, b) => a + b, 0) })).sort((a, b) => b.n - a.n);
  const top2 = vol[0].n + vol[1].n, rest = vol.slice(2).reduce((a, b) => a + b.n, 0);
  finding("find-trend",
    `<b>${esc(vol[0].name)}</b> and <b>${esc(vol[1].name)}</b> ${top2 > rest ? `run more searches than the other ${named(vol.slice(2).map((r) => r.name))} departments combined` : `run ${Math.round(top2 / (top2 + rest) * 100)}% of all searches`}. `
    + `${Words(t.days.length)} days is enough to see a weekly rhythm, not a trend.`,
    `The small charts all use one scale, so the busiest departments stand out. `
    + `Of the ${named(rank.map((r) => r.name))} departments busy enough to judge, <b>${esc(rank[0].name)}</b> is the least steady from day to day, `
    + `swinging ${(rank[0].cv * 100).toFixed(0)}% either side of about ${rank[0].mean.toFixed(0)} searches a day, `
    + `and <b>${esc(rank[rank.length - 1].name)}</b> the steadiest, at ${(rank[rank.length - 1].cv * 100).toFixed(0)}% either side of ${rank[rank.length - 1].mean.toFixed(0)}.`);
}

/* 05 - who was added and dropped */
function changesList(d) {
  const host = document.getElementById("change-list");
  const all = d.sharing_changes;
  let dir = "all";
  let county = "all";

  // One labeled line per kind, so added and dropped read apart without
  // relying on color: a label, a +/- glyph, and a struck-through name.
  const orgChips = (list, cls, label) => {
    if (!list.length) return "";
    const show = list.slice(0, 8);
    const rest = list.length - show.length;
    const glyph = cls === "add" ? "+" : "&minus;";
    const name = (o) => (cls === "rem" ? `<s>${esc(o)}</s>` : esc(o));
    return `<div class="org-line"><span class="org-label">${label} ${fmt(list.length)}</span><div class="orgs">`
      + show.map((o) => `<span class="org ${cls}"><span class="glyph" aria-hidden="true">${glyph}</span>${name(o)}</span>`).join("")
      + (rest > 0 ? `<span class="org more">and ${fmt(rest)} more</span>` : "")
      + `</div></div>`;
  };

  // The payload lists changes newest first.
  const CHANGES_SHOWN = 8;
  let expanded = false;
  const more = document.createElement("div");
  more.className = "more-row";
  host.insertAdjacentElement("afterend", more);

  const render = () => {
    const rows = all.filter((e) => (dir === "all" || e.direction === dir)
      && (county === "all" || e.county_key === county));
    const shown = expanded ? rows : rows.slice(0, CHANGES_SHOWN);
    host.innerHTML = shown.map((e) => `
      <div class="change${e.suspect ? " suspect" : ""}">
        <div class="change-when">
          <b>${esc(e.name)}</b>
          <span class="cty">${esc(e.county)}</span><br>
          ${dayLabel(e.at.slice(0, 10))} &middot; ${e.direction === "outbound" ? "who can search its cameras" : "whose cameras it can search"}
          <div class="change-delta">${fmt(e.before)} &rarr; ${fmt(e.after)}</div>
          ${e.suspect ? `<span class="flag">capture fault</span>` : ""}
        </div>
        <div>
          ${e.suspect ? `<p class="hint" style="margin:0">${esc(e.suspect_why)}. This read went wrong, so it is shown here and left out of every count on the page, and the names it produced are not listed.</p>` : ""}
          ${orgChips(e.added, "add", "Added")}${orgChips(e.removed, "rem", "Dropped")}
        </div>
      </div>`).join("") || `<div class="change"><div class="change-when">No changes match this filter.</div></div>`;
    // The newest few are shown; the whole list is one press away. Printed in
    // full it ran to 40,000px, most of the page, and buried what follows.
    more.hidden = rows.length <= CHANGES_SHOWN;
    more.innerHTML = expanded
      ? `<button type="button" class="more-btn">Show only the newest ${words(CHANGES_SHOWN)}</button>`
      : `<button type="button" class="more-btn">Show all ${fmt(rows.length)} changes</button> <span class="hint">or step through them day by day on the <a href="timeline.html">timeline</a>.</span>`;
    more.querySelector("button").addEventListener("click", () => {
      expanded = !expanded; render();
      if (!expanded) host.scrollIntoView({ block: "start" });
    });
  };

  county = defaultCounty(d);
  const ctyCtl = chips(document.getElementById("change-controls"), "1. Select a county", [
    { value: "all", label: "All counties", dot: false },
    ...d.counties.map((c) => ({ value: c.key, label: c.name, dot: false, strong: true })),
  ], (v) => v === county, (v) => { county = v; expanded = false; ctyCtl.rerender(); render(); });

  const dirCtl = chips(document.getElementById("change-controls"), "2. Select which list changed", [
    { value: "all", label: "Both", dot: false },
    { value: "outbound", label: "Who can search its cameras", dot: false },
    { value: "inbound", label: "Whose cameras it can search", dot: false },
  ], (v) => v === dir, (v) => { dir = v; expanded = false; dirCtl.rerender(); render(); });

  render();

  const real = all.filter((e) => !e.suspect);
  const adds = real.reduce((n, e) => n + e.added.length, 0);
  const rems = real.reduce((n, e) => n + e.removed.length, 0);
  document.getElementById("find-changes").innerHTML =
    `In ${fmt(d.scope.capture_days)} days of capture the archive has seen <b>${real.length}</b> changes to these departments&rsquo; sharing lists: `
    + `${fmt(adds)} organizations added and ${fmt(rems)} dropped. `
    + (all.length - real.length ? `${Words(all.length - real.length)} more ${plural(all.length - real.length, "read", "reads")} went wrong and returned page code instead of a list; ${plural(all.length - real.length, "it is", "they are")} marked in the list and left out of every count.` : "");
}

/* Every organization two or more departments have dropped since the first
   read. Newest first, because who left lately is the usual question; the
   count of departments is the other order, and one department's drops can be
   read on their own. */
function droppedTable(d) {
  const t = document.getElementById("dropped-table");
  const more = document.getElementById("dropped-more");
  const all = d.dropped_orgs;
  const ORDERS = [
    { value: "last", label: "Newest first", dot: false, by: () => 0 },
    { value: "n", label: "Most departments", dot: false, by: (a, b) => b.n - a.n },
  ];
  const SHOWN = PHONE ? 6 : 12;
  // "Kent County" alone would read as the county, so a sheriff keeps the word.
  const tagName = (name) => shortName(name.replace(/ Sheriff's Office$/, " Sheriff"));
  let order = "last", dept = "all", expanded = false;
  // The record runs over a year's end, so a day in another year says which.
  const year = d.scope.last_capture.slice(0, 4);
  const when = (iso) => `${dayLabel(iso)}${iso.slice(0, 4) === year ? "" : `, ${iso.slice(0, 4)}`}`;
  const LISTS = { outbound: "who can search its cameras", inbound: "whose cameras it can search" };

  const tag = (r, x) => `<span class="org drop${x.slug === dept ? " picked" : ""}" data-slug="${esc(x.slug)}">${esc(tagName(x.name))}`
    + `${r.first === r.last ? "" : ` <small>${when(x.day)}</small>`}</span>`;
  const render = () => {
    // The payload is newest first, and a sort that ties keeps that order.
    const rows = all.filter((r) => dept === "all" || r.drops.some((x) => x.slug === dept))
      .sort(ORDERS.find((o) => o.value === order).by);
    const shown = expanded ? rows : rows.slice(0, SHOWN);
    t.innerHTML = `<thead><tr><th>Last dropped</th><th>Organization</th><th class="num">Departments</th><th>Dropped by</th><th>Still listed by</th></tr></thead><tbody>`
      + (shown.map((r) => `<tr><td class="when">${when(r.last)}</td><td class="org-name">${esc(r.org)}</td><td class="num">${fmt(r.n)}</td>`
        + `<td class="by"><div class="orgs">${r.drops.map((x) => tag(r, x)).join("")}</div></td>`
        + `<td>${r.listed_by.length ? `${named(r.listed_by, fmt)} ${plural(r.listed_by.length, "department")}` : `<span class="muted">none</span>`}</td></tr>`).join("")
        || `<tr><td colspan="5">No organization dropped by this department was also dropped by another.</td></tr>`)
      + `</tbody>`;
    [...t.querySelectorAll("tbody tr")].forEach((tr, i) => tr.querySelectorAll(".org.drop").forEach((node) => {
      const x = shown[i].drops.find((y) => y.slug === node.dataset.slug);
      // The two lists can lose a name months apart, so each keeps its own day.
      const from = Object.keys(LISTS).filter((k) => x.lists[k]).sort((p, q) => x.lists[p].localeCompare(x.lists[q]));
      hover(node, `<b>${esc(x.name)}</b>` + (from.every((k) => x.lists[k] === x.day)
        ? `<br>dropped it on ${when(x.day)}<br><span class="k">from ${from.map((k) => LISTS[k]).join(" and ")}</span>`
        : from.map((k) => `<br>dropped it on ${when(x.lists[k])}<br><span class="k">from ${LISTS[k]}</span>`).join("")));
    }));
    more.hidden = rows.length <= SHOWN;
    more.innerHTML = `<button type="button" class="more-btn">${expanded ? `Show only the first ${words(SHOWN)}` : `Show all ${fmt(rows.length)} organizations`}</button>`;
    more.querySelector("button").addEventListener("click", () => {
      expanded = !expanded; render();
      if (!expanded) document.getElementById("dropped-controls").scrollIntoView({ block: "start" });
    });
  };

  const host = document.getElementById("dropped-controls");
  const orderCtl = chips(host, "Order", ORDERS, (v) => v === order, (v) => { order = v; expanded = false; orderCtl.rerender(); render(); });
  const slugs = new Set(all.flatMap((r) => r.drops.map((x) => x.slug)));
  const deptCtl = chips(host, "Dropped by", [
    { value: "all", label: "Any department", dot: false },
    ...d.agencies.filter((a) => slugs.has(a.slug)).map((a) => ({ value: a.slug, label: a.name, dot: false })),
  ], (v) => v === dept, (v) => { dept = v; expanded = false; deptCtl.rerender(); render(); });
  render();

  document.getElementById("dropped-hint").textContent =
    `The record starts on ${when(d.scope.first_capture)}, when the archive began reading these lists, so nothing dropped before then can appear. `
    + `A department keeps two lists and can drop an organization from one while the other still names it.`;
  const gone = all.filter((r) => !r.listed_by.length);
  const top = [...all].sort((a, b) => b.n - a.n)[0];
  document.getElementById("find-dropped").innerHTML = top
    ? `<b>${fmt(all.length)}</b> organizations have been dropped by two or more departments. `
      + `<b>${fmt(gone.length)}</b> of them are on no list these departments publish today, and ${fmt(all.length - gone.length)} are still on at least one. `
      + `<b>${esc(top.org)}</b> was dropped by the most, ${words(top.n)}.`
    : "No organization has been dropped by more than one department yet.";
}

/* 06 - networkCount range per source, grouped by county */
function radiusChart(d) {
  const svg = document.getElementById("radius");
  const groups = d.counties.map((c) => ({
    county: c,
    members: d.agencies.filter((a) => a.county_key === c.key && a.searches > 0)
      .sort((x, y) => y.net_median - x.net_median),
  })).filter((g) => g.members.length);
  // On a phone each name sits on its own line above its range.
  const LAB = PHONE ? 18 : 0;
  const rowH = 42 + LAB, headH = 30, padL = PHONE ? 0 : 196, padR = PHONE ? 52 : 92, padT = 28, w = chartW(900);
  const h = padT + groups.reduce((n, g) => n + g.members.length, 0) * rowH + groups.length * headH + 16;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  const max = Math.max(...d.agencies.map((a) => a.net_max));
  const plot = w - padL - padR;
  const x = (v) => (v / max) * plot;

  (PHONE ? [0, 3000, 6000] : [0, 1500, 3000, 4500, 6000]).forEach((tick) => {
    svg.appendChild(el("line", {
      x1: padL + x(tick), x2: padL + x(tick), y1: padT - 8, y2: h - 20,
      stroke: cssvar("--rule"), "stroke-width": 1,
    }));
    svg.appendChild(el("text", {
      x: padL + x(tick), y: padT - 14, "text-anchor": PHONE && tick === 0 ? "start" : "middle",
      "font-size": 10.5, fill: cssvar("--ink-dim"),
    }, fmt(tick)));
  });
  svg.appendChild(el("text", {
    x: w - padR + 14, y: padT - 14, "font-size": 10.5, fill: cssvar("--ink-dim"),
  }, "median"));

  let y = padT;
  groups.forEach((g) => {
    svg.appendChild(el("text", {
      x: 0, y: y + 12, "font-size": 11, "letter-spacing": "0.14em",
      fill: cssvar("--ink-dim"),
    }, g.county.name.toUpperCase()));
    y += headH;
    g.members.forEach((a) => {
      const cy = y + 10 + LAB;
      svg.appendChild(el("text", PHONE ? { x: 0, y: y + 12, "font-size": 12.5, fill: cssvar("--ink") } : {
        x: padL - 12, y: cy + 4, "text-anchor": "end",
        "font-size": 12.5, fill: cssvar("--ink"),
      }, a.name));
      svg.appendChild(el("line", {
        x1: padL + x(a.net_min), x2: padL + x(a.net_max), y1: cy, y2: cy,
        stroke: cssvar("--rule-bright"), "stroke-width": 2, "stroke-linecap": "round",
      }));
      const iqr = bar(padL + x(a.net_p25), cy - 7, Math.max(x(a.net_p75) - x(a.net_p25), 3), 14, 4);
      iqr.setAttribute("fill", cssvar("--series-1"));
      iqr.setAttribute("fill-opacity", 0.85);
      svg.appendChild(iqr);
      svg.appendChild(el("line", {
        x1: padL + x(a.net_median), x2: padL + x(a.net_median), y1: cy - 11, y2: cy + 11,
        stroke: cssvar("--ground"), "stroke-width": 5,
      }));
      svg.appendChild(el("line", {
        x1: padL + x(a.net_median), x2: padL + x(a.net_median), y1: cy - 10, y2: cy + 10,
        stroke: cssvar("--series-2"), "stroke-width": 2,
      }));
      svg.appendChild(el("text", {
        x: w - padR + 14, y: cy + 4, "font-size": 12, fill: cssvar("--ink-2"),
      }, fmt(a.net_median)));
      const hit = el("rect", { x: Math.max(padL - 4, 0), y: y - 6, width: Math.min(plot + 8, w), height: rowH - 6, fill: "transparent" });
      hover(hit, `<b>${esc(a.name)}</b> &middot; ${esc(a.county)}<br>a typical search reaches <b>${fmt(a.net_median)}</b> networks<br>
        <span class="k">middle half ${fmt(a.net_p25)} to ${fmt(a.net_p75)} &middot; full range ${fmt(a.net_min)} to ${fmt(a.net_max)} &middot; ${fmt(a.searches)} searches</span>`);
      svg.appendChild(hit);
      y += rowH;
    });
  });

  const searching = d.agencies.filter((a) => a.searches > 0);
  const measured = searching.filter((a) => a.searches >= 50).sort((a, b) => b.net_median - a.net_median);
  const hiM = measured[0], loM = measured[measured.length - 1];
  const CEIL = 5900;
  const wide = searching.filter((a) => a.net_max > CEIL);
  document.getElementById("find-radius").innerHTML =
    `A typical <b>${esc(hiM.name)}</b> search reaches <b>${fmt(hiM.net_median)}</b> camera networks. A typical <b>${esc(loM.name)}</b> search reaches <b>${fmt(loM.net_median)}</b>. `
    + `The gap is habit, not capability: <b>${wide.length}</b> of these ${searching.length} departments${wide.includes(loM) ? `, ${esc(shortName(loM.name))} among them,` : ""} have run at least one search past ${fmt(CEIL)}.`;

  document.getElementById("tbl-radius").appendChild(
    table(searching.map((a) => [a.name, a.county, fmt(a.searches), fmt(a.net_min), fmt(a.net_p25), fmt(a.net_median), fmt(a.net_p75), fmt(a.net_max)]),
      ["Department", "County", "Searches", "Narrowest", "A quarter under", "Typical", "Three quarters under", "Widest"]));
}

/* 07 - stated reason, paired with how far that kind of search travels.
   Two panels sharing one set of row labels, each on its own scale. This is
   deliberately NOT a dual-axis plot: the panels do not overlap. */
function offenseChart(d) {
  const svg = document.getElementById("offense");
  const top = d.offenses.slice(0, 18);
  // On a phone the reason sits on its own line above its two bars, and the
  // two panels share the column's width.
  const LAB = PHONE ? 17 : 0;
  const rowH = 28 + LAB, padL = PHONE ? 0 : 300, padT = 26, w = chartW(980);
  const countW = PHONE ? Math.round(w * 0.4) : 300, gapW = PHONE ? 52 : 74;
  const reachW = PHONE ? w - countW - gapW - 40 : 190;
  const countX = padL, reachX = padL + countW + gapW;
  const h = padT + top.length * rowH + 16;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  const max = top[0].count;
  const total = d.offenses.reduce((s, o) => s + o.count, 0);
  const baseline = d.wide_pct_all;

  const head = (x, label) => svg.appendChild(el("text", {
    x, y: padT - 14, "font-size": 10.5, fill: cssvar("--ink-dim"),
    "letter-spacing": "0.08em",
  }, label));
  head(countX, "SEARCHES");
  head(reachX, PHONE ? `${fmt(d.wide_reach_threshold)}+ NETWORKS` : `SHARE REACHING ${fmt(d.wide_reach_threshold)}+ NETWORKS`);

  const bx = reachX + (baseline / 100) * reachW;
  svg.appendChild(el("line", {
    x1: bx, x2: bx, y1: padT - 6, y2: padT + top.length * rowH - 8,
    stroke: cssvar("--rule-bright"), "stroke-width": 1, "stroke-dasharray": "3 3",
  }));
  svg.appendChild(el("text", {
    x: bx, y: padT + top.length * rowH + 8, "text-anchor": PHONE ? "end" : "middle",
    "font-size": 10.5, fill: cssvar("--ink-dim"),
  }, `all searches ${baseline}%`));

  top.forEach((o, i) => {
    const y0 = padT + i * rowH, y = y0 + LAB;
    const bh = 14;
    svg.appendChild(el("text", PHONE ? { x: 0, y: y0 + 10, "font-size": 12, fill: o.low ? cssvar("--ink") : cssvar("--ink-2") } : {
      x: padL - 12, y: y + bh / 2 + 4, "text-anchor": "end",
      "font-size": 12, fill: o.low ? cssvar("--ink") : cssvar("--ink-2"),
    }, o.type.length > 40 ? `${o.type.slice(0, 38)}…` : o.type));

    const b = bar(countX, y, Math.max((o.count / max) * countW, 2), bh, 4);
    b.setAttribute("fill", o.low ? cssvar("--series-2") : cssvar("--series-1"));
    svg.appendChild(b);
    svg.appendChild(el("text", {
      x: countX + (o.count / max) * countW + 10, y: y + bh / 2 + 4,
      "font-size": 11.5, fill: cssvar("--ink-2"),
    }, fmt(o.count)));

    svg.appendChild(el("rect", {
      x: reachX, y: y + 3, width: reachW, height: bh - 6, rx: 2, fill: cssvar("--ramp-0"),
    }));
    const r = bar(reachX, y + 3, Math.max((o.wide_pct / 100) * reachW, 2), bh - 6, 3);
    r.setAttribute("fill", o.wide_pct >= baseline ? cssvar("--series-3") : cssvar("--rule-bright"));
    svg.appendChild(r);
    svg.appendChild(el("text", {
      x: reachX + reachW + 10, y: y + bh / 2 + 4, "font-size": 11.5,
      fill: o.wide_pct >= baseline ? cssvar("--ink") : cssvar("--ink-dim"),
    }, `${o.wide_pct.toFixed(0)}%`));

    const hit = el("rect", { x: 0, y: y0 - 4, width: w, height: rowH - 2, fill: "transparent" });
    hover(hit, `<b>${esc(o.type)}</b><br>${fmt(o.count)} searches &middot; ${((o.count / total) * 100).toFixed(1)}% of stated reasons<br>
      <span class="k">Half of them looked through ${fmt(o.reach_median)} camera networks or fewer, and nine in ten through ${fmt(o.reach_p90)} or fewer.<br>
      ${fmt(o.wide)} of ${fmt(o.reach_n)} looked through more than ${fmt(d.wide_reach_threshold)}.</span>`);
    svg.appendChild(hit);
  });

  const low = d.offenses.filter((o) => o.low).reduce((s, o) => s + o.count, 0);
  const wc = d.offenses.find((o) => o.type === "Welfare Check");
  const al = d.offenses.find((o) => o.type === "Alcohol Offenses (Non-DUI)");
  const hom = d.offenses.find((o) => o.type === "Homicide/Death Investigation");
  document.getElementById("find-offense").innerHTML =
    `<b>${fmt(low)}</b> searches, ${((low / total) * 100).toFixed(1)}% of those with a reason, give a reason that names no crime. `
    + `Those tend to reach furthest: <b>${al.wide_pct.toFixed(0)}%</b> of alcohol searches other than drunk driving reach past ${fmt(d.wide_reach_threshold)} camera networks, `
    + `and <b>${wc.wide_pct.toFixed(0)}%</b> of welfare checks do, against <b>${hom.wide_pct.toFixed(0)}%</b> of homicide and death investigations. `
    + `One welfare check in ten reaches more than ${fmt(wc.reach_p90)} networks. The least serious reasons travel the furthest.`;

  document.getElementById("tbl-offense").appendChild(
    table(d.offenses.map((o) => [
      o.type, fmt(o.count), `${((o.count / total) * 100).toFixed(1)}%`,
      fmt(o.reach_median), fmt(o.reach_p90), `${o.wide_pct.toFixed(1)}%`, o.low ? "yes" : "",
    ]),
    ["Stated reason", "Searches", "Share", "Networks a typical search reaches", "Nine in ten reach under",
      `Share reaching ${fmt(d.wide_reach_threshold)}+`, "Names no crime"]));
}

/* 08 - hour x weekday, filterable by county */
function heatChart(d) {
  const svg = document.getElementById("heat");
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const scopes = [{ value: "all", label: "All counties", dot: false },
    ...d.counties.map((c) => ({ value: c.key, label: c.name, dot: false, strong: true }))];
  let scope = defaultCounty(d);

  const draw = () => {
    svg.textContent = "";
    const grid = scope === "all" ? d.hour_grid : d.counties.find((c) => c.key === scope).hour_grid;
    // On a phone the grid turns on its side, days across and hours down,
    // so the narrow side of the grid runs across the narrow screen.
    const gap = 3, padL = PHONE ? 30 : 52, padT = 26;
    const cw = PHONE ? Math.floor((chartW(900) - padL) / 7) - gap : 30, ch = PHONE ? 18 : 30;
    const w = PHONE ? padL + 7 * (cw + gap) : padL + 24 * (cw + gap);
    const h = PHONE ? padT + 24 * (ch + gap) + 8 : padT + 7 * (ch + gap) + 8;
    const at = (di, hr) => (PHONE ? [padL + di * (cw + gap), padT + hr * (ch + gap)] : [padL + hr * (cw + gap), padT + di * (ch + gap)]);
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.setAttribute("width", w);
    const flat = grid.flat();
    const max = Math.max(...flat, 1);

    for (let hr = 0; hr < 24; hr += 3) {
      const [hx, hy] = at(0, hr);
      svg.appendChild(el("text", PHONE
        ? { x: padL - 8, y: hy + ch / 2 + 4, "text-anchor": "end", "font-size": 10.5, fill: cssvar("--ink-dim") }
        : { x: hx + cw / 2, y: padT - 10, "text-anchor": "middle", "font-size": 10.5, fill: cssvar("--ink-dim") },
      String(hr).padStart(2, "0")));
    }
    grid.forEach((row, di) => {
      const [dx, dy] = at(di, 0);
      svg.appendChild(el("text", PHONE
        ? { x: dx + cw / 2, y: padT - 10, "text-anchor": "middle", "font-size": 11.5, fill: cssvar("--ink-2") }
        : { x: padL - 12, y: dy + ch / 2 + 4, "text-anchor": "end", "font-size": 11.5, fill: cssvar("--ink-2") },
      days[di]));
      row.forEach((v, hr) => {
        const [x, y] = at(di, hr);
        const frac = v / max;
        const step = v === 0 ? 0 : Math.min(5, 1 + Math.floor(frac * 4.999));
        const g = el("g");
        g.appendChild(el("rect", {
          x, y, width: cw, height: ch, rx: 3,
          fill: cssvar(RAMP[step]), stroke: cssvar("--rule"), "stroke-width": 1,
        }));
        if (v > 0 && frac > 0.28) {
          g.appendChild(el("text", {
            x: x + cw / 2, y: y + ch / 2 + 3.5, "text-anchor": "middle",
            "font-size": PHONE ? 10 : 10.5, fill: step >= 4 ? "#04141c" : cssvar("--ink-2"),
          }, v));
        }
        hover(g, `<b>${days[di]} ${String(hr).padStart(2, "0")}:00</b><br>${fmt(v)} searches<br><span class="k">Eastern local time</span>`);
        svg.appendChild(g);
      });
    });

    let night = 0;
    grid.forEach((row) => row.forEach((v, hr) => { if (hr >= 22 || hr < 6) night += v; }));
    const tot = flat.reduce((s, v) => s + v, 0) || 1;
    let peakDay = 0, peakHr = 0, peak = -1;
    grid.forEach((row, di) => row.forEach((v, hr) => {
      if (v > peak) { peak = v; peakDay = di; peakHr = hr; }
    }));
    const label = scopes.find((x) => x.value === scope).label;
    document.getElementById("find-heat").innerHTML =
      `${esc(label)}: searches follow office hours more than they follow crime. `
      + `The busiest hour is ${days[peakDay]} at ${String(peakHr).padStart(2, "0")}:00, with ${fmt(peak)} searches, `
      + `and <b>${((night / tot) * 100).toFixed(1)}%</b> run between 10 at night and 6 in the morning. `
      + `This chart needs months of data before it says much.`;
  };

  const ctl = chips(document.getElementById("heat-controls"), "Select a county",
    scopes, (v) => v === scope, (v) => { scope = v; ctl.rerender(); draw(); });
  draw();

  document.getElementById("heat-scale").innerHTML = `<span>Fewer</span>`
    + RAMP.map((r) => `<i style="background:var(${r})"></i>`).join("") + `<span>More</span>`;
}

/* 10 - transparency: what each portal discloses, and what none of them do */
function transparencySection(d) {
  const tr = d.transparency;
  const t = document.getElementById("trans-table");
  const PK = Object.keys(tr.prohibition_labels);

  const cell = (pct) => pct === 100
    ? `<span class="mark yes">● all rows</span>`
    : pct === 0
      ? `<span class="mark no">○ none</span>`
      : `<span class="mark no">◐ ${pct}%</span>`;

  const VAR = tr.varies;
  const pubCell = (r) => {
    const on = VAR.filter((v) => v.publishers.includes(r.slug)).length;
    const dots = VAR.map((v) => `<i class="${v.publishers.includes(r.slug) ? "on" : ""}" title="${esc(v.label)}"></i>`).join("");
    const dropped = r.dropped.length ? `<br><span class="muted">stopped publishing ${r.dropped.length} on ${dayLabel(r.dropped[0].since.slice(0, 10))}</span>` : "";
    return `<span class="mark ${on === VAR.length ? "yes" : "no"}">${on === VAR.length ? "●" : on ? "◐" : "○"} ${on} of ${VAR.length}</span><span class="dotrow">${dots}</span>${dropped}`;
  };
  t.innerHTML = `<thead><tr>
      <th>Department</th><th>Optional figures</th><th>Reason given for each search</th><th>User column</th>
      <th>Rules for using the cameras</th><th>Uses it rules out in writing</th>
    </tr></thead><tbody>`
    + tr.rows.map((r) => `<tr>
        <td>${esc(r.name)}<br><span class="muted" style="font-size:10.5px">${esc(r.county)} &middot; ${fmt(r.searches)} searches</span></td>
        <td>${pubCell(r)}</td>
        <td>${cell(r.reason_pct)}</td>
        <td>${cell(r.user_pct)}</td>
        <td>${r.has_aup ? `<span class="mark yes">● published</span>`
          : r.policy_url ? `<a class="mark yes" href="${esc(r.policy_url)}" rel="noopener">● in a linked policy</a>`
          : `<span class="mark no">○ none found</span>`}</td>
        <td>${PK.filter((k) => r.prohibitions[k]).length
          ? PK.filter((k) => r.prohibitions[k]).map((k) =>
            `<span class="org tag" style="font-size:10.5px">${esc(tr.prohibition_labels[k])}</span>`).join(" ")
          : `<span class="muted">none stated</span>`}</td>
      </tr>`).join("")
    + `</tbody>`;

  const best = tr.rows[0];
  const worst = tr.rows[tr.rows.length - 1];
  const noAup = tr.rows.filter((r) => !r.has_aup && !r.policy_url);
  const linked = tr.rows.filter((r) => !r.has_aup && r.policy_url);
  const repro = tr.rows.filter((r) => r.prohibitions.reproductive);
  const imm = tr.rows.filter((r) => r.prohibitions.immigration);
  const n = tr.rows.length;
  const changed = tr.changed;
  const byDept = {};
  changed.forEach((c) => { (byDept[c.name] ||= []).push(c); });
  finding("find-trans",
    `<b>${esc(best.name)}</b> tells you the most: ${best.published} of the ${VAR.length} optional figures, a reason on ${best.reason_pct}% of its searches and ${best.prohibition_count} uses ruled out in writing. `
    + `<b>${esc(worst.name)}</b> tells you the least: ${worst.published} of the ${VAR.length} optional figures, a reason on ${worst.reason_pct}% of its searches and the user column filled on ${worst.user_pct}%. `
    , (noAup.length ? `${Words(noAup.length)} of the ${words(n)} portals ${plural(noAup.length, "has", "have")} no rules-of-use section this archive can find (${esc(listOf(noAup.map((r) => r.name)))}). ` : `Every portal has a rules-of-use section. `)
    + (linked.length ? `${esc(listOf(linked.map((r) => r.name)))} ${plural(linked.length, "keeps its", "keep their")} rules in a separate written policy the portal links, which the column on uses ruled out does not read. ` : "")
    + `<b>${Words(repro.length)}</b> of the ${words(n)}${repro.length ? `, ${esc(listOf(repro.map((r) => r.name)))},` : ""} ${plural(repro.length, "names", "name")} reproductive rights investigations as off limits, `
    + `while ${imm.length === n ? `all ${words(n)}` : `${named(imm.map((r) => r.name))} of the ${words(n)}`} name immigration enforcement. `
    + Object.entries(byDept).map(([name, cs]) =>
      `<b>${esc(name)}</b>&rsquo;s portal was rebuilt on ${dayLabel(cs[0].since.slice(0, 10))} and stopped publishing ${esc(listOf(cs.map((c) => c.label.toLowerCase())))}, `
      + `though its search log continued; the lists it published until ${dayLabel(cs[0].last.slice(0, 10))} are the ones this page uses for it.`).join(" ")
    + (() => {
      // One sentence per caption, not per portal: the same wording on six
      // tiles is one fact.
      const groups = {};
      tr.relabeled.forEach((r) => { (groups[`${r.tile}|${r.reads}|${r.usual}`] ||= []).push(r); });
      return Object.values(groups).map((rs) => {
        const r = rs[0];
        return ` ${esc(listOf(rs.map((x) => x.name)))} ${plural(rs.length, "labels its", "label their")} ${r.tile} figure `
          + `&ldquo;${boldOther(r.reads)}&rdquo; where the other portals say &ldquo;${boldOther(r.usual)}&rdquo;, so the two do not count the same thing.`;
      }).join("");
    })());

  const uc = d.user_column;
  const fills = uc.rows.filter((r) => r.filled_pct === 100);
  document.getElementById("user-column").innerHTML =
    `<h4>The user column does not name anyone</h4>`
    + `<p>Each search in the downloadable log has a user column. ${named(fills.map((r) => r.name), Words)} of the ${words(uc.rows.length)} portals fill it on every search, and every `
    + `one fills it with <span class="quote">${esc(uc.marker)}</span>. The column says an officer ran the search and hides which one, so <b>no portal here identifies an `
    + `officer</b>, not even by a stand-in name that would show two searches came from the same person.</p>`
    + `<p>That makes the user column in the table above a weaker difference than it looks. `
    + (uc.blank_portals.length
      ? `${esc(listOf(uc.blank_portals))} ${plural(uc.blank_portals.length, "leaves", "leave")} it empty`
      : "One portal leaves it empty")
    + (uc.partial_portals.length
      ? ` and ${esc(listOf(uc.partial_portals))} ${plural(uc.partial_portals.length, "fills", "fill")} it on `
        + `${uc.rows.find((r) => r.name === uc.partial_portals[0]).filled_pct}% of rows`
      : "")
    + `, which can look like more or less openness. It is not: none of them shows who searched, `
    + `because the field is blanked out before it is published. This archive checks that on every build.</p>`;

  document.getElementById("tier-floor-h").textContent = `What all ${words(n)} publish`;
  document.getElementById("tier-floor").innerHTML =
    tr.universal.map(([, label]) => `<li>${esc(label)}</li>`).join("");
  document.getElementById("tier-varies").innerHTML =
    VAR.map((v) => `<li>${esc(v.label)}<span>${v.publishers.length} of ${n}`
      + `${v.silent.length ? `; not ${esc(listOf(v.silent.map((sl) => tr.rows.find((r) => r.slug === sl).name)))}` : ""}</span></li>`).join("");
  document.getElementById("tier-absent").innerHTML =
    tr.absent.map(([label, why]) => `<li>${esc(label)}<span>${esc(why)}</span></li>`).join("");

  const mostShared = [...d.agencies].sort((a, b) => b.out_total - a.out_total)[0];
  document.getElementById("one-way").innerHTML = `
    <h4>The audit only looks one way</h4>
    <p>Each portal offers a downloadable log of the searches <em>its own officers ran</em>, with the time,
    how far each search reached, and usually the reason. That is the transparency people point to.</p>
    <p>The ${fmt(d.orgs_total)} outside organizations can search these cameras too, and their searches appear
    in no public log on any of these portals. ${esc(mostShared.name)} is the most widely shared department here:
    its log covers ${fmt(mostShared.searches)} searches by its own officers, while
    ${fmt(mostShared.out_total)} outside agencies can search the same cameras with no public log at all.
    The published log shows the smaller half of what happens.</p>
    <p class="quote">"All system access requires a valid law enforcement reason. All system activity is
    routinely audited. All system access is stored indefinitely." The record is real and kept forever.
    The public sees thirty days of one direction of it.</p>`;

  const pp = d.policy_vs_practice;
  const conflict = pp.filter((r) => r.prohibits && r.traffic > 0);
  const nolimit = pp.filter((r) => !r.prohibits && r.traffic > 0);
  document.getElementById("policy-practice").innerHTML = `
    <h4>Where the policy and the log disagree</h4>
    <p>${named(pp.filter((r) => r.prohibits).map((r) => r.name), Words)} of the ${words(pp.length)} portals rule out traffic enforcement as a use of the cameras. Their own search logs include searches
    whose stated reason is a traffic offense.</p>
    ${pp.filter((r) => r.prohibits || r.traffic).map((r) => `
      <div class="pp-row">
        <span>${esc(r.name)}</span>
        <span class="${r.prohibits ? "yes" : "no"}">${r.prohibits ? "rules out traffic enforcement" : "no such rule"}</span>
        <span>${fmt(r.traffic)} traffic searches</span>
      </div>`).join("")}
    <p style="margin-top:1rem">This sets two of a department&rsquo;s own statements side by side; it does not prove a rule was broken.
    A traffic offense can come up inside a criminal investigation, and the portal never publishes the
    notes that would settle which it was. The department publishes the rule and a number, and withholds the one detail that would let anyone check.</p>
    ${conflict.length ? `<p><b>${esc(listOf(conflict.map((r) => r.name)))}</b> publish both the rule and the searches.
      ${nolimit.length ? `<b>${esc(nolimit[0].name)}</b> has no such rule and logged the most traffic searches of any department, ${fmt(nolimit[0].traffic)}.` : ""}</p>` : ""}
    ${checkableRules(d)}
    ${(d.linked_policies || []).filter((p) => p.had_out).map((p) => `
      <h4 style="margin-top:1.6rem">${esc(p.name)}&rsquo;s sharing list and its written policy</h4>
      <p>${policyListText(d, p)} <a href="${esc(p.url)}" rel="noopener">Read the policy</a>.</p>`).join("")}`;
}

/* Which ruled-out uses the published records can test. The search log can
   speak to a rule only when Flock's list of reasons has a matching entry, and
   the sharing lists can speak to immigration by whether an immigration agency
   is on them. Everything here is read from the data, so a reason Flock adds
   later, or an agency that joins a list, changes the sentence. */
const REASON_FOR = {
  immigration: /immigra/i, traffic: /^Traffic Infraction$/, reproductive: /reproduct|abortion/i,
  protected_class: null, personal: null,
};
const IMMIGRATION_AGENCY = /immigration|\bICE\b|homeland|customs|border patrol|\bCBP\b|\bHSI\b|\bDHS\b/i;
function checkableRules(d) {
  const tr = d.transparency;
  const PL = tr.prohibition_labels;
  const types = d.offenses.map((o) => o.type);
  const ruled = Object.keys(PL).filter((k) => tr.rows.some((r) => r.prohibitions[k]));
  const testable = ruled.filter((k) => REASON_FOR[k] && types.some((t) => REASON_FOR[k].test(t)));
  const untestable = ruled.filter((k) => !testable.includes(k));
  if (!ruled.length) return "";
  const lower = (k) => PL[k].charAt(0).toLowerCase() + PL[k].slice(1);
  // Every organization on the lists, not only the "[Federal]" ones: an
  // immigration office listed without the prefix would still count.
  const imm = d.org_map.entries.map((e) => e.n).filter((n) => IMMIGRATION_AGENCY.test(n));
  const silent = d.policy_vs_practice.filter((r) => r.total === 0
    && Object.values(tr.rows.find((x) => x.slug === r.slug).prohibitions).some(Boolean));
  let out = `<p><b>Which rules the records can check.</b> A search log can test a rule only when Flock&rsquo;s list of reasons has a matching entry. `;
  out += testable.length
    ? `${esc(listOf(testable.map((k) => PL[k])))} ${plural(testable.length, "has one", "have one")}. `
    : `None of the uses ruled out here has one. `;
  if (untestable.length) {
    out += `${esc(listOf(untestable.map((k, i) => (i ? lower(k) : PL[k]))))} ${plural(untestable.length, "has", "have")} no matching reason, `
      + `so the logs cannot show whether ${plural(untestable.length, "that rule holds", "those rules hold")}. `;
  }
  if (untestable.includes("immigration")) {
    out += imm.length
      ? `The sharing lists do name ${plural(imm.length, "an immigration agency", "immigration agencies")} that can search these cameras: ${esc(listOf(imm))}. `
      : `The sharing lists can speak to immigration another way: no immigration agency is among the ${fmt(d.org_map.entries.length)} outside organizations they say can search these cameras. `;
  }
  if (silent.length) {
    out += `${esc(listOf(silent.map((r) => r.name)))} ${plural(silent.length, "gives", "give")} no reason on any search, so none of ${plural(silent.length, "its", "their")} rules can be checked at all.`;
  }
  return out + `</p>`;
}

/* Scorecard: three comparisons built from figures shown in other sections.
   Each list keeps its own color, so no two read as one scale, and each
   bar's hover gives the inputs behind it. */
function scorecardSection(d) {
  const sc = d.scorecard;
  const host = document.getElementById("scorecard");
  const row = (name, value, frac, color, tipHtml, faded) => `
    <div class="sc-row${faded ? " faded" : ""}" data-tip="${esc(tipHtml)}">
      <span class="sc-name">${esc(name)}</span>
      <span class="sc-track"><span class="sc-bar" style="width:${(Math.max(0, Math.min(1, frac)) * 100).toFixed(1)}%;background:var(${color})"></span></span>
      <span class="sc-val">${value}</span>
    </div>`;
  const score = (v) => (v === 10 || v === 0 ? String(v) : v.toFixed(1));

  const maxTraffic = Math.max(1, ...sc.traffic.map((r) => r.traffic));
  const traffic = sc.traffic.map((r) => row(r.name, fmt(r.traffic), r.traffic / maxTraffic, "--series-2",
    `${fmt(r.traffic)} of ${fmt(r.total)} searches with a stated reason`)).join("");

  const LOST = { limits: "Uses not ruled out in writing", figures: "Figures not published", dropped: "Figures it stopped publishing",
    lists: "Sharing lists hidden", officer: "Searches with no officer named", reason: "Searches with no reason given" };
  const transparency = sc.transparency.map((r) => {
    const why = Object.entries(r.lost).filter(([, v]) => v > 0)
      .map(([k, v]) => `${LOST[k]}: &minus;${v.toFixed(1)}`).join("<br>");
    return row(r.name, score(r.score), r.score / 10, "--series-1", why || "Lost no points");
  }).join("");
  const notes = sc.transparency.filter((r) => r.city_file || r.dropped.length).map((r) => {
    const parts = [];
    if (r.city_file) parts.push(`${esc(r.name)}&rsquo;s search records now come as a monthly file from the city, not a live portal, so they can be edited or redacted before anyone sees them.`);
    if (r.dropped.length) {
      const since = dayLabel(r.dropped.map((x) => x.since).sort()[0].slice(0, 10));
      parts.push(`On ${since} its portal ${r.city_file ? "also " : ""}stopped showing ${words(r.dropped.length)} ${plural(r.dropped.length, "figure")} it had shown in our earlier captures.`);
    }
    return `<p class="sc-note">${parts.join(" ")}</p>`;
  }).join("");

  const rated = sc.reach.filter((r) => r.rated);
  const unrated = sc.reach.filter((r) => !r.rated);
  const reach = rated.map((r) => row(r.name, score(r.score), r.score / 10, "--series-3",
    `${r.wide_pct}% of searches near its widest reach<br>${fmt(r.per_alert)} cars recorded per hotlist alert`)).join("");
  const reachFoot = [
    unrated.length ? `${esc(listOf(unrated.map((r) => `${r.name} (${fmt(r.searches)} ${plural(r.searches, "search", "searches")})`)))} ran fewer than ${fmt(sc.min_searches)} searches, too few to rate fairly.` : "",
    sc.reach_left_off.length ? `${esc(listOf(sc.reach_left_off))} ${plural(sc.reach_left_off.length, "doesn&rsquo;t", "don&rsquo;t")} publish the figures this score needs and ${plural(sc.reach_left_off.length, "is", "are")} left off.` : "",
  ].filter(Boolean).join(" ");

  host.innerHTML = `
    <div class="sc-block">
      <h4>Searches for Traffic After Ruling Traffic Out</h4>
      <p class="sc-sub">Each of these portals says the cameras won&rsquo;t be used for traffic enforcement. Searches in the archive that give a traffic offense as the reason.</p>
      ${traffic || `<p class="sc-sub">No department that rules out traffic enforcement logged a traffic search.</p>`}
      <p class="sc-foot">A traffic search can also come up inside a criminal investigation, and the portals don&rsquo;t publish the notes that would tell the two apart.</p>
    </div>
    <div class="sc-block">
      <h4>Transparency</h4>
      <p class="sc-sub">Out of 10, higher is better. Points come off for uses not ruled out in writing, figures not published or no longer published, hidden sharing lists, and searches that name no officer or give no reason.</p>
      ${transparency}
      ${notes}
    </div>
    <div class="sc-block">
      <h4>How Wide the Searches Cast</h4>
      <p class="sc-sub">Out of 10. Higher means wider searches and more data sharing. How often a search goes out at close to the widest reach the department has used, and how many cars its cameras record for each hotlist alert.</p>
      ${reach}
      ${reachFoot ? `<p class="sc-foot">${reachFoot}</p>` : ""}
    </div>`;
  host.querySelectorAll(".sc-row").forEach((n) => hover(n, n.dataset.tip));
}

/* 11 - the size of the whole network, measured from the search audit */
function networkSize(d) {
  const ns = d.network_size;
  const svg = document.getElementById("netsize");
  if (!ns.series.length) return;

  const days = [...new Set(ns.series.flatMap((r) => r.days))].sort();
  const padL = PHONE ? 48 : 64, padR = PHONE ? 22 : 18, padT = 20, padB = 38, W = chartW(980), H = PHONE ? 240 : 300;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", W);
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const X = (day) => padL + (days.indexOf(day) / (days.length - 1)) * plotW;
  const all = ns.series.flatMap((r) => r.ceiling);
  const lo = Math.floor(Math.min(...all) / 200) * 200 - 200;
  const hi = Math.ceil(Math.max(...all) / 200) * 200;
  const Y = (v) => padT + plotH - ((v - lo) / (hi - lo)) * plotH;

  for (let g = 0; g <= 4; g += 1) {
    const v = lo + ((hi - lo) / 4) * g;
    svg.appendChild(el("line", { x1: padL, x2: W - padR, y1: Y(v), y2: Y(v),
      stroke: cssvar("--rule"), "stroke-width": 1 }));
    svg.appendChild(el("text", { x: padL - 10, y: Y(v) + 4, "text-anchor": "end",
      "font-size": 10.5, fill: cssvar("--ink-dim") }, fmt(Math.round(v))));
  }
  // A date label is dropped where it would run into the one before it,
  // which is what thins them on a phone.
  let labelEnd = -Infinity;
  days.forEach((day, i) => {
    if (i % 5 !== 0 && i !== days.length - 1) return;
    const lx = X(day);
    if (lx - 16 < labelEnd || lx + 16 > W) return;
    labelEnd = lx + 16 + 6;
    svg.appendChild(el("text", { x: lx, y: H - padB + 18, "text-anchor": "middle",
      "font-size": 10.5, fill: cssvar("--ink-dim") }, `${day.slice(5, 7)}/${day.slice(8)}`));
  });

  ns.series.forEach((r, i) => {
    const color = cssvar(SERIES[i % SERIES.length]);
    const pts = r.days.map((day, j) => [X(day), Y(r.ceiling[j])]);
    svg.appendChild(el("path", {
      d: pts.map((p, j) => `${j ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" "),
      fill: "none", stroke: color, "stroke-width": 2,
      "stroke-linejoin": "round", "stroke-linecap": "round",
    }));
    pts.forEach((pt) => svg.appendChild(el("circle", { cx: pt[0].toFixed(1), cy: pt[1].toFixed(1), r: 3,
      fill: color, stroke: cssvar("--ground"), "stroke-width": 1 })));
  });
  // The dots are too small for a finger, so the whole plot answers with the
  // nearest day, both departments at once.
  const cross = el("line", { y1: padT, y2: padT + plotH, stroke: cssvar("--ink-dim"), "stroke-dasharray": "3 3", opacity: 0 });
  svg.appendChild(cross);
  const hit = el("rect", { x: padL, y: padT, width: plotW, height: plotH, fill: "transparent" });
  ["pointerleave", "tipoff"].forEach((ev) => hit.addEventListener(ev, () => cross.setAttribute("opacity", 0)));
  hover(hit, (e) => {
    const rect = svg.getBoundingClientRect();
    const at = ((e.clientX - rect.left) / rect.width) * W;
    const day = days.reduce((x, y) => (Math.abs(X(y) - at) < Math.abs(X(x) - at) ? y : x));
    cross.setAttribute("x1", X(day)); cross.setAttribute("x2", X(day)); cross.setAttribute("opacity", 1);
    return `<b>${dayLabel(day)}</b><br><span class="k">widest search that day</span><br>` + ns.series.map((r, i) => {
      const j = r.days.indexOf(day);
      return `<span style="color:${cssvar(SERIES[i % SERIES.length])}">&#9679;</span> ${esc(r.name)}: `
        + `<b>${j < 0 ? `none past ${fmt(ns.threshold)}` : `${fmt(r.ceiling[j])} networks`}</b>`;
    }).join("<br>");
  });
  svg.appendChild(hit);

  document.getElementById("net-legend").innerHTML = ns.series.map((r, i) =>
    `<span><i style="background:var(${SERIES[i % SERIES.length]})"></i> ${esc(r.name)}</span>`).join("")
    + `<span>widest search each day, counting only days with one past ${fmt(ns.threshold)} camera networks</span>`;

  const a = ns.series[0], b = ns.series[1];
  const worst = ns.agreement.length
    ? Math.max(...ns.agreement.map((x) => Math.abs(x.diff))) : 0;
  finding("find-net",
    `The national network shrank by about <b>${(Math.abs(a.change) / a.first * 100).toFixed(0)}%</b> in ${a.span_days} days. `
    + `<b>${esc(a.name)}</b>&rsquo;s widest search reached ${fmt(a.first)} camera networks at the start of the archive and ${fmt(a.last)} at the end, <b>${fmt(-a.change)}</b> fewer.`,
    `That is about ${Math.abs(a.slope).toFixed(0)} networks a day. `
    + (b ? `<b>${esc(b.name)}</b>&rsquo;s widest searches fell at the same pace, and the two agreed to within ${fmt(worst)} networks on all ${ns.agreement.length} days both ran one. ` : "")
    + `${b ? "The two departments" : esc(a.name)} share with mostly different agencies, so this is not one department&rsquo;s partners leaving.`);

  const ov = ns.overlap;
  document.getElementById("net-limit").innerHTML = `
    <h4>Can this say which agencies left? No</h4>
    <p>The widest search counts camera networks across the whole country, not organizations, and it falls by about ${Math.abs(a.slope).toFixed(0)} a day.
    Only the sharing lists can name an organization that left, and they name two or three a day.</p>
    ${ov.length ? `<p>On days when both are available, they do not move together:</p>
      ${ov.map((o) => `<div class="pp-row">
        <span>${dayLabel(o.day)}</span>
        <span class="${o.delta != null && o.delta < -20 ? "yes" : "no"}">${o.delta == null ? "first day" : `widest search ${o.delta > 0 ? "+" : ""}${o.delta}`}</span>
        <span>${o.named} ${plural(o.named, "organization")} named as leaving</span>
      </div>`).join("")}
      <p style="margin-top:1rem">They measure different things, and no arithmetic joins them.</p>` : ""}
    <p><b>What would work.</b> Given months of daily reads, there will be days when exactly one organization leaves and the widest search drops by a known amount, which is how many networks that organization brought with it. There ${ov.length === 1 ? "is one day" : `are ${fmt(ov.length)} days`} with both signals so far.</p>`;
}

/* ------------------------------------------------------------------ */

function footerNotes(d) {
  const span = (a, key) => {
    const vals = a.series.map((s) => s[key]).filter((v) => v != null);
    return vals.length > 1 ? { first: vals[0], last: vals[vals.length - 1] } : null;
  };
  const withSeries = d.agencies.filter((a) => a.series.length > 1);
  const veh = withSeries.map((a) => ({ a, s: span(a, "vehicles") })).filter((x) => x.s);
  const down = veh.filter((x) => x.s.last < x.s.first).length;
  const real = d.sharing_changes.filter((e) => !e.suspect);
  // Inclusive local days, the same count the timeline prints for its window.
  const spanDays = d.scope.capture_days;
  const widest = [...d.network_departures].sort((a, b) => b.n - a.n)[0];
  const bits = [
    `In ${fmt(spanDays)} days of capture the archive recorded <b>${real.length}</b> changes to sharing lists that the live portals do not show`
    + (widest ? `, including one organization dropped by ${words(widest.n)} departments in ${words(widest.span_days + 1)} ${plural(widest.span_days + 1, "day")}.` : "."),
  ];
  if (veh.length) {
    bits.push(`The vehicle counts move both ways over the same span, falling for ${down} of ${veh.length} departments, `
      + `which is how you can tell they cover the last thirty days and are not running totals.`);
  }
  const faults = d.sharing_changes.length - real.length;
  if (faults) {
    bits.push(`It also caught ${faults} bad ${plural(faults, "read")}, where a portal returned page code instead of the sharing list and recovered hours later. `
      + `A single reading would have taken the error for the truth.`);
  }
  document.getElementById("foot-archive").innerHTML = bits.join(" ");
  const filed = d.agencies.filter((a) => cityFile(a));
  const fc = document.getElementById("foot-city-file");
  if (filed.length) {
    fc.hidden = false;
    fc.innerHTML = `<strong>Days behind.</strong> Flock&rsquo;s own portals list searches as a rolling thirty days, current as of the page. `
      + `${esc(listOf(filed.map((a) => a.name)))} ${plural(filed.length, "has", "have")} not done that since the portal began linking a file its city posts once a month instead, so ${plural(filed.length, "its searches arrive", "their searches arrive")} in a batch after the month closes. `
      + `A department read every day can still be behind, so the archive counts days behind from the last day that file covers, not from the last read: `
      + `${esc(listOf(filed.map((a) => `${a.name} was ${a.days_behind} ${plural(a.days_behind, "day")} behind on the ${dayLabel(d.scope.last_capture)} read, for a file through ${dayLabel(a.audit_source.through)}`)))}. `
      + `The count falls back once the next file is posted, and the days between are drawn as a gap, never as days with no searches.`;
  }
  document.getElementById("foot-unresolved").textContent =
    `${d.unresolved_orgs.length} of ${fmt(d.orgs_total)} organizations name no state that can be read and are left off the map and the state ranking.`;
  document.getElementById("foot-built").innerHTML =
    `Built ${d.generated_at.replace("T", " ").replace("Z", " UTC")} from ` // leak-linter:allow (build stamp, not a schedule)
    + `<a href="${esc(d.archive_repo)}/commit/${esc(d.archive_commit)}">archive commit ${esc(d.archive_commit)}</a>`
    + `${d.archive_commit_at ? ` of ${esc(d.archive_commit_at.slice(0, 10))}` : ""}. `
    + `The archive itself is public: <a href="${esc(d.archive_repo)}">${esc(d.archive_repo.replace("https://", ""))}</a>.`;
  document.getElementById("gen").textContent = refreshedLabel(d.generated_at);
}

/* --- department profile, a re-view of everything else on one card ---- */

function profilePanel(d) {
  const host = document.getElementById("profile-controls");
  const body = document.getElementById("profile-body");
  const byAgency = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const hit = Object.fromEntries(d.exposure.hit_rate.map((r) => [r.slug, r]));
  const rec = Object.fromEntries(d.exposure.reciprocity.map((r) => [r.slug, r]));
  const pos = Object.fromEntries(d.posture.rows.map((r) => [r.slug, r]));
  const tra = Object.fromEntries(d.transparency.rows.map((r) => [r.slug, r]));
  const PL = d.transparency.prohibition_labels;
  const events = {};
  d.sharing_changes.forEach((c) => {
    if (c.suspect) return;
    events[c.slug] = (events[c.slug] || 0) + (c.added || []).length + (c.removed || []).length;
  });

  // Opens on the first county's first department (Kent County Sheriff's Office), so the
  // card says something before anyone picks; clicking it again closes it.
  let open = (d.counties[0] && d.counties[0].slugs.find((sl) => byAgency[sl])) || null;
  // One chip group per county, in the page order, so the departments read as
  // a breakdown of each county rather than one flat row of thirteen.
  const ctls = [];
  const select = (v) => { open = v; ctls.forEach((c) => c.rerender()); render(); };
  d.counties.forEach((c) => {
    const items = c.slugs.filter((sl) => byAgency[sl]).map((sl) => ({ value: sl, label: byAgency[sl].name, dot: false }));
    ctls.push(chips(host, c.name, items, (v) => v === open, (v) => select(open === v ? null : v)));
  });
  openProfile = (slug) => select(slug);

  function fig(label, value, note) {
    return `<div class="prof-fig"><span>${esc(label)}</span>`
      + `<span>${value}${note ? ` <small>${note}</small>` : ""}</span></div>`;
  }
  const notShown = (a, field) => (a.dropped.some((x) => x.field === field) ? "no longer published" : "not published");

  function render() {
    if (!open) {
      body.innerHTML = '<p class="hint" style="margin:0">'
        + "Select an agency above to open its card.</p>";
      return;
    }
    const a = byAgency[open];
    const h = hit[open] || {}, r = rec[open] || {}, p = pos[open] || {}, t = tra[open] || {};
    const topKind = (d.fingerprint.top[open] || [])[0];
    const rate = h.per_1k == null ? notShown(a, "hits")
      : `${h.per_1k}${h.comparable ? "" : "<small> counted differently</small>"}`;
    const ruled = Object.keys(PL).filter((k) => (t.prohibitions || {})[k]).map((k) => PL[k].toLowerCase());
    const pol = linkedPolicy(d, open);
    // Searches as two line items: the portal's own rolling count from the
    // latest read (recentSearches), and everything the archive holds. The
    // second is dated from the oldest search it holds with the first read
    // beside it, because each portal's first read took in the thirty days it
    // was still showing.
    const rs = recentSearches(d, a);
    const recent = rs.n == null
      ? fig("Searches in the last 30 days", notShown(a, "searches"), "")
      : fig("Searches in the last 30 days", fmt(rs.n), "its portal&rsquo;s own count"
        + (rs.heading ? `, under the heading &ldquo;${esc(rs.heading)}&rdquo;` : ""));
    const kept = fig("Searches on record", fmt(a.searches),
      a.search_days ? `back to ${dayLabel(a.search_days[0])}; first read ${dayLabel(a.first_read_day)}` : "");
    body.innerHTML = `<div class="prof-card${a.stalled ? " stalled" : ""}">`
      + `<h3>${esc(a.name)}</h3>`
      + `<p class="prof-sub">${esc(a.county)} &middot; ${esc(freshness(d, a).text)}</p>`
      + `<div class="prof-figs main">`
      + fig("Cameras it reports", a.cameras != null ? fmt(a.cameras) : "not published",
        a.camera_def ? (/and other cameras/i.test(a.camera_def) ? "plate readers <b>and other cameras</b>" : "plate readers") : "")
      + recent
      + kept
      + fig(`Outside orgs that can search ${a.name}\u2019s cameras`, a.had_out ? fmt(a.out_total) : "not published",
        a.had_out ? `in ${a.out_states} ${plural(a.out_states, "state")}${a.publishes_out ? "" : `, as of ${dayLabel(a.list_as_of.outbound.slice(0, 10))}`}` : "")
      + fig("Orgs that allow it to search their cameras", a.had_in ? fmt(a.in_total) : "not published",
        a.had_in && r.mutual != null ? `${fmt(r.mutual)} of them both ways` : "")
      + `</div>`
      + (a.stalled ? `<p class="prof-note warn">${stalledText(a)}</p>` : "")
      + (cityFile(a) ? `<p class="prof-note">${cityFileText(a)}</p>` : "")
      + `<p class="prof-links">`
      + (a.portal_url ? `<a href="${esc(a.portal_url)}" rel="noopener">Open its live portal &#8599;</a>` : "")
      + `<a href="${esc(a.archive_url)}" rel="noopener">See every copy the archive kept &#8599;</a>`
      + (pol ? `<a href="${esc(pol.url)}" rel="noopener">Read its written policy &#8599;</a>` : "")
      + `</p>`
      + (pol ? `<details class="prof-more"><summary>What its written policy says</summary>`
        + `<p class="prof-note">${esc(a.name)} keeps its rules for the cameras in a separate document its portal links. `
        + `The version the city posted on ${dayLabel(pol.posted)}, ${pol.posted.slice(0, 4)} says:</p>`
        + `<ul class="prof-policy">${pol.says.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
        + (pol.had_out ? `<p class="prof-note">${policyListText(d, pol, false)}</p>` : "")
        + `</details>` : "")
      + `<details class="prof-more"><summary>More about ${esc(a.name)}</summary>`
      + `<div class="prof-figs">`
      + fig("A typical search reaches", fmt(p.median), "camera networks")
      + fig("Its widest search reached", fmt(p.ceiling), "camera networks")
      + fig("Hotlist alerts", rate, h.per_1k == null ? "" : "per 1,000 vehicles seen")
      + fig("Vehicles its cameras saw", a.vehicles != null ? fmt(a.vehicles) : notShown(a, "vehicles"), a.vehicles != null ? "last 30 days" : "")
      + fig("Searches with a reason given", `${t.reason_pct}%`, "")
      + fig("Access given, none back", r.only_out != null ? fmt(r.only_out) : "not known",
        r.only_out != null ? "organizations with access to its data that share none of their own with it" : "needs both of its sharing lists")
      + fig("Sharing-list changes seen", fmt(events[open] || 0), `since ${dayLabel(a.first_read_day)}`)
      + `</div>`
      + `<p class="prof-note">`
      + (ruled.length ? `Its portal rules out ${esc(listOf(ruled))} in writing. ` : "Its portal rules out no use of the cameras in writing. ")
      + (topKind ? `Its most common stated reason for a search is <b>${esc(topKind.type)}</b>, at ${topKind.pct}% of searches. ` : "")
      + (p.pct ? `${p.pct.own}% of its searches looked only at its own cameras.` : "")
      + `</p></details>`
      + `</div>`;
  }
  render();
}

/* --- organization search over the whole outbound network ------------- */

function orgSearch(d) {
  const om = d.org_map;
  const input = document.getElementById("org-q");
  const note = document.getElementById("org-q-note");
  const out = document.getElementById("org-results");
  const LIMIT = 24;
  const B = countyBuckets(d);
  const keyed = om.entries.map((e) => ({
    e, hay: `${e.n} ${e.p || ""} ${e.s || ""}`.toLowerCase(),
  }));

  /* Outbound only: this indexes who can query these cameras. The inbound
     lists are a different population and are not searchable here, so the note
     says so rather than letting a miss read as a bug. */
  const blurb = `${fmt(om.entries.length)} organizations that can search these cameras, `
    + `across ${d.states_total} states. Type at least two characters.`;
  note.textContent = blurb;

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) {
      out.innerHTML = "";
      note.textContent = blurb;
      return;
    }
    const hits = keyed.filter((k) => k.hay.includes(q)).map((k) => k.e);
    note.textContent = hits.length
      ? `${fmt(hits.length)} match${hits.length === 1 ? "" : "es"}`
        + (hits.length > LIMIT ? `, showing the first ${LIMIT}` : "")
      : "No organization matches that.";
    out.innerHTML = hits.slice(0, LIMIT).map((e) => {
      const via = om.agency_keys.filter((sl, i) => (e.a >> i) & 1).map((sl) => om.agency_names[sl]);
      const where = [e.p, e.s].filter(Boolean).join(", ");
      return `<div class="org-hit">`
        + `<i style="background:var(${B.css(e.c)})" title="${esc(B.label(e.c))}"></i>`
        + `<span><b>${esc(e.n)}</b>`
        + `<span class="where">${esc(om.kind_labels[e.k] || e.k)}`
        + `${where ? ` &middot; ${esc(where)}` : ""}`
        + `${e.h === "none" || e.h === "state" ? " &middot; not placed precisely" : ""}</span>`
        + `<span class="via">Can search: ${via.length ? esc(listOf(via)) : "no current portal"}</span>`
        + `</span></div>`;
    }).join("");
  };
  input.addEventListener("input", draw);
  draw();
}

/* 05 - one-way access, and what the cameras flag */

function exposureSection(d) {
  const rows = d.exposure.reciprocity;
  const svg = document.getElementById("recip");
  /* Each row is the department's two published lists drawn either side of
     one center line: to the left, who can search its cameras; to the right,
     whose cameras it can search. The organizations on both lists sit against
     the line, the same length on each side, and the one-way remainder runs
     outward, so a lopsided department draws a lopsided shape. On a phone the
     name and county sit on one line above the bars. */
  // Each side is named in full; a phone breaks the name over two lines.
  const LAB = PHONE ? 18 : 0, HEAD = PHONE ? 42 : 26;
  const rowH = 40 + (PHONE ? 4 : 0), padL = PHONE ? 0 : 196, padT = HEAD + 6, w = chartW(900);
  const h = padT + rows.length * rowH + 10;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  const room = PHONE ? 38 : 48;  // for the count beyond each bar's outer end
  const mid = padL + (w - padL) / 2;
  const half = (w - padL) / 2 - room - 2;
  const max = Math.max(...rows.map((r) => Math.max(r.out, r.inb)));
  const total = (r) => r.mutual + r.only_out + r.only_in;
  const x = (v) => (v / max) * half;
  const both = "--series-1", oneWay = "--series-2";
  // The left bar's outer end is rounded on its left, so it mirrors bar().
  const barLeft = (x0, y, bw, bh, r) => {
    const rr = Math.max(0, Math.min(r, bw));
    return el("path", { d: bw <= 0 ? "" : `M${x0 + bw},${y} H${x0 + rr} a${rr},${rr} 0 0 0 ${-rr},${rr} `
      + `V${y + bh - rr} a${rr},${rr} 0 0 0 ${rr},${rr} H${x0 + bw} Z` });
  };
  const side = (x0, anchor, lines) => (PHONE ? lines : [lines.join(" ")]).forEach((line, i) => svg.appendChild(
    el("text", { x: x0, y: 14 + i * 16, "text-anchor": anchor, "font-size": 12, fill: cssvar("--ink") }, line)));
  side(mid - 8, "end", ["Who can search", "its cameras"]);
  side(mid + 8, "start", ["Whose cameras", "it can search"]);
  svg.appendChild(el("line", { x1: mid, x2: mid, y1: HEAD - 4, y2: h - 6, stroke: cssvar("--rule-bright") }));

  rows.forEach((r, i) => {
    const y0 = padT + i * rowH, y = y0 + LAB;
    const bh = PHONE ? 18 : 20;
    if (PHONE) {
      const t = el("text", { x: 0, y: y0 + 12, "font-size": 12.5, fill: cssvar("--ink") }, r.name);
      t.appendChild(el("tspan", { fill: cssvar("--ink-dim"), "font-size": 11 }, ` \u00b7 ${r.county}`));
      svg.appendChild(t);
    } else {
      svg.appendChild(el("text", {
        x: padL - 12, y: y + bh / 2 + 4, "text-anchor": "end", "font-size": 12.5,
        fill: cssvar("--ink"),
      }, r.name));
      svg.appendChild(el("text", {
        x: padL - 12, y: y + bh / 2 + 18, "text-anchor": "end", "font-size": 11,
        fill: cssvar("--ink-dim"),
      }, r.county));
    }
    const short = esc(shortName(r.name));
    const bothTip = `<b>${esc(r.name)}</b><br>${fmt(r.mutual)} organizations are on both of its lists: `
      + `they can search its cameras and it can search theirs`;

    // Left: who can search its cameras. Both ways against the line, one way beyond.
    const wb = x(r.mutual), wo = x(r.only_out);
    const lb = bar(mid - 1 - wb, y, wb, bh, 0);
    lb.setAttribute("fill", cssvar(both));
    hover(lb, bothTip);
    svg.appendChild(lb);
    inBar(svg, mid - 1 - wb / 2, y + bh / 2, wb, r.mutual);
    if (r.only_out > 0) {
      const lo = barLeft(mid - 1 - wb - wo, y, Math.max(wo - 2, 0), bh, 4);
      lo.setAttribute("fill", cssvar(oneWay));
      hover(lo, `<b>${esc(r.name)}</b><br>${fmt(r.only_out)} organizations can search its cameras, `
        + `but ${short} cannot search theirs`);
      svg.appendChild(lo);
      inBar(svg, mid - 1 - wb - wo / 2 - 1, y + bh / 2, wo - 2, r.only_out);
    }
    svg.appendChild(el("text", {
      x: mid - 1 - wb - wo - 6, y: y + bh / 2 + 4, "text-anchor": "end", "font-size": 12, fill: cssvar("--ink-2"),
    }, fmt(r.out)));

    // Right: whose cameras it can search, mirrored.
    const wi = x(r.only_in);
    const rb = bar(mid + 1, y, Math.max(wb - (r.only_in > 0 ? 2 : 0), 0), bh, r.only_in > 0 ? 0 : 4);
    rb.setAttribute("fill", cssvar(both));
    hover(rb, bothTip);
    svg.appendChild(rb);
    inBar(svg, mid + 1 + wb / 2, y + bh / 2, wb, r.mutual);
    if (r.only_in > 0) {
      const ro = bar(mid + 1 + wb, y, wi, bh, 4);
      ro.setAttribute("fill", cssvar(oneWay));
      hover(ro, `<b>${esc(r.name)}</b><br>${short} can search the cameras of ${fmt(r.only_in)} organizations `
        + `that cannot search its own`);
      svg.appendChild(ro);
      inBar(svg, mid + 1 + wb + wi / 2, y + bh / 2, wi, r.only_in);
    }
    svg.appendChild(el("text", {
      x: mid + 1 + wb + wi + 6, y: y + bh / 2 + 4, "font-size": 12, fill: cssvar("--ink-2"),
    }, fmt(r.inb)));
    rowTap(svg, 0, y0, mid - 1, rowH - 3, `<b>${esc(r.name)}</b><br>${fmt(r.out)} organizations can search its cameras`
      + part(both, `${fmt(r.mutual)} whose cameras it can search back`) + part(oneWay, `${fmt(r.only_out)} whose cameras it cannot`));
    rowTap(svg, mid + 1, y0, w - mid - 1, rowH - 3, `<b>${esc(r.name)}</b><br>it can search the cameras of ${fmt(r.inb)} organizations`
      + part(both, `${fmt(r.mutual)} that can search its cameras back`) + part(oneWay, `${fmt(r.only_in)} that cannot`));
  });

  /* rows arrive sorted by (one-way outward minus one-way inward), so the two
     ends of the array ARE the two extremes this paragraph is about. Naming
     slugs here would let the prose drift from the data. */
  const gv = rows[0];
  const wk = rows[rows.length - 1];
  const mutualShare = Math.round(
    rows.reduce((n, r) => n + r.mutual, 0) / rows.reduce((n, r) => n + total(r), 0) * 100);
  const excl = d.exposure.reciprocity_excluded;
  /* Each paragraph of the fold names its own subject, so none depends on the
     one before it. */
  const more = [`<b>${esc(wk.name)}</b> is the reverse: it can search the cameras of ${fmt(wk.only_in)} organizations that cannot search its cameras.`];
  const also = gv.also;
  if (also.depts.length && also.pct >= 50) {
    more.push(`<b>${esc(gv.name)}</b> probably did not pick its ${fmt(gv.only_out)} one at a time. `
      + `${fmt(also.n)} of them (${also.pct}%) can also search the cameras of ${esc(listOf(also.depts.map((r) => shortName(r.name))))}. `
      + `That much overlap suggests the ${words(also.depts.length + 1)} departments joined the same large sharing network. `
      + `The portals do not name any network, so this is our reading of the lists.`);
  }
  if (excl.length) {
    more.push(`${esc(listOf(excl.map((r) => r.name)))} ${plural(excl.length, "does", "do")} not publish both lists, so ${plural(excl.length, "it is", "they are")} not in the chart.`);
  }
  finding("find-recip",
    `Across the ${named(rows.map((r) => r.name))} departments that publish both lists, only <b>${mutualShare}%</b> of these relationships run both ways. `
    + `<b>${esc(gv.name)}</b> is the most lopsided: ${fmt(gv.out)} outside organizations can search its cameras, and it can search the cameras of only ${fmt(gv.mutual)} of them. `
    + `The other <b>${fmt(gv.only_out)}</b> can look in without ${esc(shortName(gv.name))} being able to look back.`,
    more.join("</p><p>"));

  /* hotlist match rate */
  const hits = d.exposure.hit_rate.filter((r) => r.per_1k != null);
  const svg2 = document.getElementById("hitrate");
  const LAB2 = PHONE ? 18 : 0;
  const rh = 34 + LAB2 - (PHONE ? 6 : 0), pl = PHONE ? 0 : 196, pr = PHONE ? 40 : 96, pt = 8, w2 = chartW(900);
  const h2 = pt + hits.length * rh + 14;
  svg2.setAttribute("viewBox", `0 0 ${w2} ${h2}`);
  svg2.setAttribute("width", w2);
  const hmax = Math.max(...hits.map((r) => r.per_1k));
  const plot2 = w2 - pl - pr;

  hits.forEach((r, i) => {
    const y0 = pt + i * rh, y = y0 + LAB2;
    const bh = 18;
    svg2.appendChild(el("text", PHONE ? {
      x: 0, y: y0 + 12, "font-size": 12.5, fill: r.comparable ? cssvar("--ink") : cssvar("--ink-2"),
    } : {
      x: pl - 12, y: y + bh / 2 + 4, "text-anchor": "end", "font-size": 12.5,
      fill: r.comparable ? cssvar("--ink") : cssvar("--ink-2"),
    }, PHONE && !r.comparable ? `${r.name} (counted differently)` : r.name));
    const bw = (r.per_1k / hmax) * plot2;
    const m = bar(pl, y, bw, bh, 4);
    if (r.comparable) {
      m.setAttribute("fill", cssvar("--series-1"));
    } else {
      m.setAttribute("fill", cssvar("--ramp-1"));
      m.setAttribute("stroke", cssvar("--rule-bright"));
      m.setAttribute("stroke-dasharray", "3 3");
    }
    const hitTip = `<b>${esc(r.name)}</b><br>${r.per_1k} alerts per 1,000 vehicles`
      + `<br><span class="k">${fmt(r.hits)} alerts over ${fmt(r.vehicles)} vehicles</span>`
      + (r.comparable ? "" : `<br><span class="k">${esc(r.scope)}</span>`);
    hover(m, hitTip);
    svg2.appendChild(m);
    svg2.appendChild(el("text", {
      x: pl + bw + 10, y: y + bh / 2 + 4, "font-size": 12,
      fill: r.comparable ? cssvar("--ink-2") : cssvar("--ink-dim"),
    }, r.comparable || PHONE ? String(r.per_1k) : `${r.per_1k} (counted differently)`));
    rowTap(svg2, 0, y0, w2, rh - 4, hitTip);
  });

  const ranked = hits.filter((r) => r.comparable);
  const top = ranked[0], bot = ranked[ranked.length - 1];
  const perCam = ranked.map((r) => r.per_camera).filter(Boolean);
  const unrated = d.exposure.hit_rate.filter((r) => r.per_1k == null);
  const agencyBy = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const stoppedOn = (sl) => ((agencyBy[sl] || {}).dropped || []).find((x) => x.field === "hits" || x.field === "vehicles");
  finding("find-hits",
    `<b>${esc(top.name)}</b>&rsquo;s cameras raise ${top.per_1k} hotlist alerts per thousand vehicles and `
    + `<b>${esc(bot.name)}</b>&rsquo;s raise ${bot.per_1k}, a <b>${d.exposure.spread}-fold</b> difference. `
    + `The rate says something about the roads, not about how a department uses the system.`,
    `Busier cameras do not explain it: vehicles per camera runs from ${fmt(Math.min(...perCam))} to ${fmt(Math.max(...perCam))}, and the ranking does not follow. `
    + `The two counts are different kinds of thing. One flagged car passing thirty cameras in a month is thirty alerts but one vehicle, `
    + `so a camera on a road with more stolen cars or wanted drivers alerts more often, and a denser camera network counts the same car more times. `
    + `The portals publish nothing that would separate the two.`
    + (unrated.length ? ` ${esc(listOf(unrated.map((r) => (stoppedOn(r.slug)
      ? `${r.name}, which stopped publishing its vehicle and alert counts on ${dayLabel(stoppedOn(r.slug).since.slice(0, 10))},`
      : `${r.name}, which publishes no vehicle or alert count,`))))} ${plural(unrated.length, "is", "are")} not drawn.` : ""));

  document.getElementById("hit-caveat").innerHTML =
    `<h4>One of these is counted differently</h4>`
    + `<p>${esc((hits.find((r) => !r.comparable) || {}).name || "")} labels the same figure `
    + `&ldquo;Total Hotlist Alerts (Includes KCSO and Nationwide Partners)&rdquo;, where every other portal says `
    + `&ldquo;Number of Hotlist Hits&rdquo;. It counts more alerts over the same vehicles, so its rate is drawn but not ranked. `
    + `Two portals built from the same template can put differently counted numbers in boxes that look identical; only the label shows it.</p>`;

  document.getElementById("tbl-exposure").appendChild(
    table([
      ...d.exposure.reciprocity.map((r) => {
        const hr = d.exposure.hit_rate.find((x) => x.slug === r.slug) || {};
        return [r.name, r.county, fmt(r.out), fmt(r.inb), fmt(r.mutual), fmt(r.only_out),
          fmt(r.only_in), hr.per_1k == null ? "not published" : String(hr.per_1k),
          hr.comparable === false ? "alerts counted differently" : ""];
      }),
      ...excl.map((r) => {
        const hr = d.exposure.hit_rate.find((x) => x.slug === r.slug) || {};
        return [r.name, r.county, "", "", "", "", "", hr.per_1k == null ? "not published" : String(hr.per_1k), `does not publish ${r.missing}`];
      }),
    ], ["Department", "County", "Can search its cameras", "It can search theirs", "Both ways",
      "Only they can search", "Only it can search", "Hotlist alerts per 1,000 vehicles", "Note"]));
}

/* 10 - search posture and offense fingerprint */

function postureSection(d) {
  const p = d.posture;
  const svg = document.getElementById("posture");
  // On a phone the name, then the counts, sit on two lines above a bar
  // that takes the whole width.
  const LAB = PHONE ? 34 : 0;
  const rowH = PHONE ? 66 : 42, padL = PHONE ? 0 : 196, padR = PHONE ? 0 : 160, padT = 10, w = chartW(900);
  const h = padT + p.rows.length * rowH + 14;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  const plot = w - padL - padR;
  /* Gray for searches that stayed on the department's own cameras, then the
     blue ramp for searches that went outside, paler the more networks they
     reached, so the own-or-outside split reads before the bands do. Dark
     fills take light text and pale ones dark. */
  const shade = ["--ink-dim", "--ramp-2", "--ramp-3", "--ramp-4", "--ramp-5"];
  const ink = ["--ground", "--ink", "--ink", "--ground", "--ground"];
  const own = (r) => Math.round(r.band_pct.own);
  // Most searches kept at home first, so the gray shrinks down the chart.
  const order = [...p.rows].sort((x, y) => y.band_pct.own - x.band_pct.own || y.n - x.n);

  document.getElementById("posture-legend").innerHTML = p.bands.map((t, i) =>
    (i === 1 ? `<span class="legend-group">Searched other networks, reaching:</span>` : "")
    + `<span><i style="background:var(${shade[i]})"></i> ${esc(t.label)}</span>`).join("");

  const splitText = (r, x, y, size, anchor) => {
    const t = el("text", { x, y, "font-size": size, fill: cssvar("--ink-2"), ...(anchor ? { "text-anchor": anchor } : {}) });
    t.appendChild(el("tspan", { fill: cssvar("--ink") }, `${own(r)}% own`));
    t.appendChild(el("tspan", {}, " \u00b7 "));
    t.appendChild(el("tspan", { fill: cssvar("--ramp-5") }, `${100 - own(r)}% outside`));
    return t;
  };

  order.forEach((r, i) => {
    const y0 = padT + i * rowH, y = y0 + LAB;
    const bh = 20;
    const thin = (t) => { if (r.thin) t.appendChild(el("tspan", { fill: cssvar("--series-2") }, " \u00b7 thin sample")); return t; };
    if (PHONE) {
      svg.appendChild(el("text", { x: 0, y: y0 + 12, "font-size": 12.5, fill: cssvar("--ink") }, r.name));
      const sub = splitText(r, 0, y0 + 27, 11);
      sub.insertBefore(el("tspan", { fill: cssvar("--ink-dim") }, `${fmt(r.n)} searches \u00b7 `), sub.firstChild);
      svg.appendChild(thin(sub));
    } else {
      svg.appendChild(el("text", {
        x: padL - 12, y: y + bh / 2 + 4, "text-anchor": "end", "font-size": 12.5,
        fill: cssvar("--ink"),
      }, r.name));
      svg.appendChild(thin(el("text", {
        x: padL - 12, y: y + bh / 2 + 18, "text-anchor": "end", "font-size": 11,
        fill: cssvar("--ink-dim"),
      }, `${fmt(r.n)} searches`)));
    }

    let cx = padL;
    p.bands.forEach((t, ti) => {
      const pct = r.band_pct[t.key];
      if (!pct) return;
      const sw = (pct / 100) * plot;
      const last = p.bands.slice(ti + 1).every((z) => !r.band_pct[z.key]);
      const m = bar(cx, y, Math.max(sw - (last ? 0 : 2), 0), bh, last ? 4 : 0);
      m.setAttribute("fill", cssvar(shade[ti]));
      const what = ti === 0 ? "looked only at its own cameras"
        : `reached ${t.label.toLowerCase().replace(/ networks$/, "")} camera networks`;
      hover(m, `<b>${esc(r.name)}</b><br>${pct}% of its searches ${esc(what)}`
        + `<br><span class="k">${fmt(r.band_counts[t.key])} of ${fmt(r.n)} searches; its widest reached ${fmt(r.ceiling)} networks</span>`);
      svg.appendChild(m);
      inBar(svg, cx + (sw - (last ? 0 : 2)) / 2, y + bh / 2, sw - 2, `${Math.round(pct)}%`, ink[ti]);
      cx += sw;
    });
    rowTap(svg, 0, y0, w, rowH - 6, `<b>${esc(r.name)}</b><br>${fmt(r.n)} searches, by how many camera networks each reached`
      + p.bands.map((t, ti) => (r.band_pct[t.key] ? part(shade[ti], `${esc(t.label)}: ${r.band_pct[t.key]}%`) : "")).join("")
      + `<br><span class="k">its widest reached ${fmt(r.ceiling)}</span>`);
    if (PHONE) return;
    svg.appendChild(splitText(r, padL + plot + 12, y + bh / 2 + 4, 12));
  });

  const wide = p.rows.filter((r) => r.ceiling >= 5000);
  const narrow = [...wide].sort((a, b) => a.median - b.median)[0];
  const broad = [...wide].sort((a, b) => b.median - a.median)[0];
  finding("find-posture",
    `<b>${p.full_pool} of ${p.total}</b> departments have run at least one search across the whole national network of about six thousand camera networks, `
    + `so what separates them is habit, not access. `
    , `A typical <b>${esc(broad.name)}</b> search reaches ${fmt(broad.median)} camera networks; `
    + `a typical <b>${esc(narrow.name)}</b> search reaches ${fmt(narrow.median)}, and ${own(narrow)}% of its searches look only at its own cameras. `
    + `Both could search the country. One usually does not.`);

  /* offense fingerprint matrix */
  const f = d.fingerprint;
  const short = (sl) => shortName(f.names[sl]);
  const t = document.getElementById("fp-table");
  const bandOf = (v) => {
    const breaks = [0.2, 0.3, 0.4, 0.5];
    let i = 0;
    while (i < breaks.length && v >= breaks[i]) i += 1;
    return `--ramp-${i + 1}`;
  };
  t.innerHTML = `<thead><tr><th></th>`
    + f.slugs.map((s) => `<th class="rot">${esc(short(s))}</th>`).join("")
    + `</tr></thead><tbody>`
    + f.slugs.map((a, i) => `<tr><td>${esc(f.names[a])}</td>`
      + f.slugs.map((b, j) => {
        if (i === j) return `<td class="cell self">&middot;</td>`;
        const v = f.matrix[i][j];
        return `<td class="cell" data-a="${i}" data-b="${j}" `
          + `style="background:var(${bandOf(v)})">${v.toFixed(2)}</td>`;
      }).join("") + `</tr>`).join("")
    + `</tbody>`;
  [...t.querySelectorAll("td.cell[data-a]")].forEach((td) => {
    const a = f.slugs[+td.dataset.a], b = f.slugs[+td.dataset.b];
    const pair = f.pairs.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
    if (!pair) return;
    const av = pair.a === a ? pair.a_pct : pair.b_pct;
    const bv = pair.a === a ? pair.b_pct : pair.a_pct;
    hover(td, `<b>${esc(short(a))} vs ${esc(short(b))}</b><br>${esc(pair.driver)}`
      + `<br><span class="k">${esc(short(a))} ${av}% &middot; ${esc(short(b))} ${bv}%</span>`);
  });

  document.getElementById("fp-scale").innerHTML =
    "Least different" + [1, 2, 3, 4, 5].map((n) =>
      `<i style="background:var(--ramp-${n})"></i>`).join("") + "Most different"
    + `<span style="margin-left:0.6rem">0.00 to ${Math.max(...f.pairs.map((x) => x.jsd)).toFixed(2)}`
    + " on a scale where 0 is an identical mix of stated reasons and 1 is no overlap at all</span>";

  const most = f.pairs[0], least = f.pairs[f.pairs.length - 1];
  document.getElementById("find-fp").innerHTML =
    `<b>${esc(short(most.a))}</b> and <b>${esc(short(most.b))}</b> have the least in common: `
    + `${esc(most.driver)} accounts for ${most.a_pct}% of one department&rsquo;s searches and `
    + `${most.b_pct}% of the other&rsquo;s. `
    + `<b>${esc(short(least.a))}</b> and <b>${esc(short(least.b))}</b> search for the most similar reasons. `
    + `The cameras and the vendor are identical everywhere on this page; what each department points them at `
    + `is not. `
    + (f.too_small.length
      ? `${esc(listOf(f.too_small.map((s) => `${s.name} (${s.n} ${plural(s.n, "search", "searches")} with a reason)`)))} `
        + `${f.too_small.length === 1 ? "has" : "have"} fewer than ${f.min_searches} searches with a reason given, too few to compare, `
        + `and ${f.too_small.length === 1 ? "is" : "are"} left out.`
      : "");

  document.getElementById("tbl-fp").appendChild(
    table(f.pairs.map((x) => [short(x.a), short(x.b), x.jsd.toFixed(3), x.driver,
      `${x.a_pct}%`, `${x.b_pct}%`]),
    ["Department", "Department", "Divergence", "Biggest difference", "Share", "Share"]));
}

/* 12 - sustained runs of searches */

function burstsSection(d) {
  const b = d.bursts;
  const rows = b.rows.filter((r) => r.searches > 0);
  const svg = document.getElementById("bursts");
  const rowH = 40, padL = 196, padR = 150, padT = 10, w = 900;
  const h = padT + rows.length * rowH + 14;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.setAttribute("width", w);
  const plot = w - padL - padR;
  const max = Math.max(...rows.map((r) => r.in_burst_pct), 5);

  rows.forEach((r, i) => {
    const y = padT + i * rowH;
    const bh = 20;
    svg.appendChild(el("text", {
      x: padL - 12, y: y + bh / 2 + 4, "text-anchor": "end", "font-size": 12.5,
      fill: cssvar("--ink"),
    }, r.name));
    svg.appendChild(el("text", {
      x: padL - 12, y: y + bh / 2 + 18, "text-anchor": "end", "font-size": 11,
      fill: cssvar("--ink-dim"),
    }, `${fmt(r.searches)} searches`));
    const bw = (r.in_burst_pct / max) * plot;
    if (bw > 0) {
      const m = bar(padL, y, bw, bh, 4);
      m.setAttribute("fill", cssvar("--series-1"));
      hover(m, `<b>${esc(r.name)}</b><br>${r.in_burst_pct}% of searches sit inside a run`
        + `<br><span class="k">${fmt(r.bursts)} runs, largest ${r.largest}</span>`);
      svg.appendChild(m);
    }
    svg.appendChild(el("text", {
      x: padL + Math.max(bw, 2) + 10, y: y + bh / 2 + 4, "font-size": 12,
      fill: cssvar(r.bursts ? "--ink-2" : "--ink-dim"),
    }, r.bursts ? `${r.in_burst_pct}%  ${fmt(r.bursts)} run${r.bursts === 1 ? "" : "s"}` : "no runs"));
  });

  const busy = rows.filter((r) => r.bursts > 0);
  const lead = busy[0];
  const quiet = rows.filter((r) => r.bursts === 0);
  document.getElementById("find-bursts").innerHTML =
    `The archive holds <b>${fmt(b.total)}</b> runs of ${b.min_searches} or more searches with no `
    + `${Math.round(b.gap_seconds / 60)}-minute gap inside them. `
    + `They are concentrated: <b>${esc(lead.name)}</b> accounts for ${fmt(lead.bursts)} of them and spends `
    + `${lead.in_burst_pct}% of its searching inside one, while ${named(quiet.map((r) => r.name), fmt)} of the ${rows.length} departments `
    + `never string five together at all. `
    + `They are also narrow: the median run spends <b>${b.median_focus}%</b> of its searches on one stated `
    + `reason, and ${fmt(b.single_reason)} of ${fmt(b.focus_n)} runs never leave a single reason at all. `
    + `That is as far as the data goes. The portals redact the user column to a placeholder, so nothing here `
    + `can say whether a run is one officer working straight through or several people busy at once, and the `
    + `page does not claim it.`;

  document.getElementById("runs").innerHTML = b.top.map((x) =>
    `<div class="run">`
    + `<div class="n">${x.n} <small>searches in ${x.minutes} min</small></div>`
    + `<div class="who">${esc(x.name)}</div>`
    + `<div class="when">${esc(x.start)}${x.reach_median != null
      ? ` &middot; reach ${fmt(x.reach_median)}` : ""}`
    + `${x.focus != null ? ` &middot; ${x.focus}% one reason` : ""}</div>`
    + `<div class="kinds">${x.kinds.length
      ? esc(x.kinds.map((k) => `${k.type} x${k.n}`).join(", ")) : "no stated reason"}</div>`
    + `</div>`).join("");
}

/* 04 - cameras on the ground: the portal's count against the map */

function camerasSection(d) {
  const cam = d.cameras;
  const svg = document.getElementById("cammap");
  const host = document.getElementById("cam-controls");
  const panel = document.getElementById("cam-panel");
  if (!cam || !cam.available) {
    panel.innerHTML = '<p class="hint">The camera inventory was not available to this build.</p>';
    return;
  }
  // On a phone the frames stack one per row at the column's width.
  const W = chartW(900), PAD = 18, LABEL = 22;
  const GRID_H = PHONE ? Math.round(W * 0.8) : 300, FOCUS_H = PHONE ? Math.round(W * 1.1) : 600;
  const rows = cam.rows;
  const N = rows.length;

  /* One frame per county. A single frame spanning Kalamazoo to Detroit would
     make every city a speck; each frame fits its own county's boundaries and
     shows the cameras that fall inside that frame, whoever runs them. A
     focused county is drawn alone at full width, and a focused department
     is that county's frame fitted to the department's own boundary. */
  const byKey = {};
  rows.forEach((r) => { (byKey[r.county_key] ||= []).push(r); });
  const frames = d.counties.map((c) => ({ c, rows: byKey[c.key] || [] })).filter((f) => f.rows.length);
  svg.setAttribute("width", W);

  /* Color is the operator tag, which is the thing the reader has to weigh:
     a camera tagged to this agency, a camera tagged to someone else, or a
     camera nobody has attributed. Fixed to the entity, never to the filter. */
  const OP = [
    { o: 2, label: "Owner recorded as this department", css: "--series-1" },
    { o: 1, label: "Owner recorded as someone else", css: "--series-2" },
    { o: 0, label: "No owner recorded", css: "--rule-bright" },
  ];
  const opCss = (o) => (OP.find((x) => x.o === o) || OP[2]).css;

  // "all", "county:<key>" or a department slug. Opens on the first county
  // in page order (Kent County), the same rule every county-level control
  // follows; "All" is one click away.
  const firstCounty = frames[0] ? `county:${frames[0].c.key}` : "all";
  let sel = firstCounty;
  const focusOf = () => (sel === "all" ? null
    : sel.startsWith("county:") ? { county: sel.slice(7) }
      : { slug: sel, county: rows.find((r) => r.slug === sel).county_key });
  const shapes = {}, dots = [];

  function layout() {
    svg.textContent = "";
    Object.keys(shapes).forEach((k) => delete shapes[k]);
    dots.length = 0;
    const defs = el("defs");
    svg.appendChild(defs);
    const focus = focusOf();
    const shown = focus ? frames.filter((f) => f.c.key === focus.county) : frames;
    const ncols = focus || PHONE ? 1 : Math.min(3, shown.length);
    const cellW = W / ncols, cellH = focus ? FOCUS_H : GRID_H;
    svg.setAttribute("viewBox", `0 0 ${W} ${Math.ceil(shown.length / ncols) * cellH}`);
    svg.setAttribute("aria-label", focus
      ? `Map of ${focus.slug ? rows.find((r) => r.slug === focus.slug).name : shown[0].c.name} with jurisdiction outlines and a dot for every mapped license-plate camera`
      : "One map frame per county with jurisdiction outlines and a dot for every mapped license-plate camera");
    shown.forEach((f, i) => drawFrame(f, i, ncols, cellW, cellH, defs, focus));
  }

  function drawFrame(f, i, ncols, cellW, cellH, defs, focus) {
    const col = i % ncols, row = Math.floor(i / ncols);
    const cx0 = col * cellW, cy0 = row * cellH;
    // Fit to the focused department, with room around it for its
    // neighbors; otherwise to every department in the county.
    const fitRows = focus && focus.slug ? f.rows.filter((r) => r.slug === focus.slug) : f.rows;
    const pts = [];
    fitRows.forEach((r) => (cam.outlines[r.slug] || []).forEach((ring) => ring.forEach((p) => pts.push(p))));
    const g = el("g");
    const clipId = `camclip${i}`;
    const clip = el("clipPath", { id: clipId });
    clip.appendChild(el("rect", { x: cx0, y: cy0, width: cellW, height: cellH }));
    defs.appendChild(clip);
    g.setAttribute("clip-path", `url(#${clipId})`);
    svg.appendChild(g);
    svg.appendChild(el("rect", { x: cx0 + 0.5, y: cy0 + 0.5, width: cellW - 1, height: cellH - 1, fill: "none", stroke: cssvar("--rule") }));
    const mirroredHere = f.rows.some((r) => r.mirrored);
    svg.appendChild(el("text", { x: cx0 + PAD, y: cy0 + 15, "font-size": 11, "letter-spacing": "0.14em", fill: cssvar("--ink-dim") },
      `${f.c.name.toUpperCase()}${mirroredHere ? "" : " · NOT COVERED BY THE MAP"}`));
    if (!pts.length) return;
    const lat0 = (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2;
    const kx = Math.cos(lat0 * Math.PI / 180);
    const xs = pts.map((p) => p[0] * kx), ys = pts.map((p) => -p[1]);
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (focus && focus.slug) {
      const mx = (x1 - x0) * 0.12, my = (y1 - y0) * 0.12;
      x0 -= mx; x1 += mx; y0 -= my; y1 += my;
    }
    const k = Math.min((cellW - PAD * 2) / (x1 - x0), (cellH - LABEL - PAD * 2) / (y1 - y0));
    const ox = cx0 + (cellW - (x1 - x0) * k) / 2 - x0 * k;
    const oy = cy0 + LABEL + (cellH - LABEL - (y1 - y0) * k) / 2 - y0 * k;
    const project = (lat, lng) => [lng * kx * k + ox, -lat * k + oy];
    const box = { w: (cx0 - ox) / (kx * k), e: (cx0 + cellW - ox) / (kx * k), n: (oy - cy0 - LABEL) / k, s: (oy - cy0 - cellH) / k };
    const dotR = focus ? 4.2 : 3.2;

    f.rows.forEach((r) => {
      const rings = cam.outlines[r.slug] || [];
      const dPath = rings.map((ring) => ring.map(([lng, lat], j) => {
        const [x, y] = project(lat, lng);
        return `${j ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join("") + "Z").join("");
      const path = el("path", { d: dPath, class: `juris${r.mirrored ? "" : " unmirrored"}` });
      path.dataset.slug = r.slug;
      hover(path, () => `<b>${esc(r.name)}</b><br>${r.mirrored ? `${fmt(r.mapped)} mapped ${plural(r.mapped, "camera")} inside its area` : "outside the area the map covers"}`, { tap: false });
      // Clicking the focused department steps back out to its county.
      path.addEventListener("click", () => { select(sel === r.slug ? `county:${r.county_key}` : r.slug); });
      g.appendChild(path);
      shapes[r.slug] = path;
    });

    if (!mirroredHere) return;
    cam.points.forEach((p) => {
      if (p.lat < box.s || p.lat > box.n || p.lng < box.w || p.lng > box.e) return;
      const [x, y] = project(p.lat, p.lng);
      const c = el("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: dotR, class: "cam" });
      c.setAttribute("fill", cssvar(opCss(p.o)));
      const r = p.j >= 0 ? rows[p.j] : null;
      hover(c, `<b>${r ? esc(r.name) : "Outside these departments&rsquo; areas"}</b>`
        + `<br>${OP.find((x) => x.o === p.o).label.toLowerCase()}${p.f ? "" : "<br><span class=\"k\">not recorded as a Flock camera</span>"}`);
      g.appendChild(c);
      dots.push({ node: c, p, r: dotR });
    });
  }

  const items = [{ value: "all", label: `All ${words(N)}`, dot: false }]
    .concat(frames.map((f) => ({ value: `county:${f.c.key}`, label: f.c.name, dot: false, strong: true })))
    .concat(rows.map((r) => ({ value: r.slug, label: r.name, dot: false })));
  const select = (v) => { sel = v; ctl.rerender(); layout(); draw(); };
  const ctl = chips(host, "Select a county or department", items, (v) => v === sel, select);

  function draw() {
    const focus = focusOf();
    rows.forEach((r) => {
      const s = shapes[r.slug];
      if (!s) return;
      s.classList.toggle("sel", !!(focus && focus.slug === r.slug));
      s.classList.toggle("dim", !!(focus && focus.slug && focus.slug !== r.slug));
    });
    dots.forEach(({ node, p, r }) => {
      const inSel = !focus || !focus.slug ? true : (p.j >= 0 && rows[p.j].slug === focus.slug);
      node.setAttribute("fill-opacity", inSel ? 1 : 0.18);
      node.setAttribute("r", inSel ? r : r * 0.7);
    });
    renderPanel();
  }


  /* The panel beside the map says only what the map shows. How it compares
     with the portals is section 3, so the two sources never share a box. */
  function renderPanel() {
    const inScope = (r) => sel === "all" || (sel.startsWith("county:") ? r.county_key === sel.slice(7) : r.slug === sel);
    const scope = rows.filter((r) => inScope(r) && r.mirrored);
    const unm = rows.filter((r) => inScope(r) && !r.mirrored);
    const sum = (k) => scope.reduce((n, r) => n + (r[k] || 0), 0);
    const one = sel !== "all" && !sel.startsWith("county:") ? rows.find((r) => r.slug === sel) : null;
    const head = one ? esc(one.name) : sel === "all" ? `All ${words(N)} departments` : esc(frames.find((f) => f.c.key === sel.slice(7)).c.name);
    const sub = one ? `${esc(one.county)} &middot; area: ${esc(one.boundary)}`
      : `${words(scope.length + unm.length)} ${plural(scope.length + unm.length, "department")} with a portal`;
    if (one && !one.mirrored) {
      panel.innerHTML = `<h4 class="cam-panel-head">${head}</h4><p class="hint" style="margin:0 0 0.8rem">${sub}</p>`
        + `<p class="cam-verdict">The map this archive reads does not cover this area, so it can say nothing here.</p>`;
      return;
    }
    const makes = one ? (one.other_makes || []) : [];
    panel.innerHTML = `<h4 class="cam-panel-head">${head}</h4>`
      + `<p class="hint" style="margin:0 0 0.8rem">${sub}</p>`
      + `<div class="cam-figs">`
      + `<div><span>Cameras on the map inside</span><span>${fmt(sum("mapped"))}<small>${fmt(sum("flock"))} recorded as Flock cameras</small></span></div>`
      + `<div><span>Owner: the department</span><span>${fmt(sum("op_agency"))}</span></div>`
      + `<div><span>Owner: someone else</span><span>${fmt(sum("op_other"))}${one && one.other_operators && one.other_operators.length ? `<small>${esc(listOf(one.other_operators.map((o) => o.name)))}</small>` : ""}</span></div>`
      + `<div><span>No owner recorded</span><span>${fmt(sum("op_untagged"))}</span></div>`
      + (one && one.other_make ? `<div><span>Another make</span><span>${fmt(one.other_make)}<small>${esc(listOf(makes.map((m) => m.name)))}</small></span></div>` : "")
      + (!one ? `<div><span>Outside every area</span><span>${sel === "all" ? fmt(cam.region_live - cam.in_any) : "&ndash;"}<small>${sel === "all" ? "in the areas the map covers" : "pick All to count"}</small></span></div>` : "")
      + `</div>`
      + (unm.length ? `<p class="hint">Not covered by the map: ${esc(listOf(unm.map((r) => r.name)))}.</p>` : "")
      + `<p class="cam-verdict">${one ? "How this compares with the department&rsquo;s own count is in section 3 below." : "Pick a department, or click its outline, to zoom in. Section 3 below sets these counts against the portals."}</p>`;
  }

  layout();
  draw();

  // Where the dots come from, in two sentences. Each area is read from
  // OpenStreetMap once a day, by one of two reads (the shared mirror, and the
  // archive's own read of the counties the mirror leaves out), so the copy
  // gives one total; only a stale second read is named, since it leaves
  // those areas undrawn. The per-department panel lists every make.
  const src = cam.sources || [];
  const inv = src.find((x) => x.kind === "inventory");
  const own = src.find((x) => x.kind === "ledger");
  document.getElementById("cam-sources").innerHTML = inv
    ? (() => {
      const total = inv.cameras + (own && own.used ? own.cameras : 0);
      const ms = cam.makes_read || [];
      const flock = ms.find((m) => /flock/i.test(m.name));
      const others = ms.filter((m) => m !== flock);
      const otherN = others.reduce((n, m) => n + m.n, 0);
      const makes = ms.length
        ? ` ${fmt(flock ? flock.n : 0)} are recorded as Flock Safety`
          + (otherN ? `, ${fmt(otherN)} as other makes (mostly ${esc(listOf(others.slice(0, 2).map((m) => m.name)))})` : "")
          + (cam.no_make_read ? `, and ${fmt(cam.no_make_read)} with no make` : "") + `.`
        : "";
      return `The map draws ${fmt(total)} cameras from OpenStreetMap, the volunteer map DeFlock is built on, read once a day and last edited ${esc(cam.as_of ? dayLabel(cam.as_of) : "on an unknown date")}.`
        + makes
        + (own && !own.used ? ` ${esc(listOf(own.areas))} show as not covered: the last read of them, on ${esc(own.read ? dayLabel(own.read) : "an unknown date")}, is too old to draw.` : "");
    })()
    : "";

  const unmirrored = rows.filter((r) => !r.mirrored);
  document.getElementById("cam-legend").innerHTML = OP.map((o) =>
    `<span><i style="background:var(${o.css});border-radius:50%"></i> ${o.label}</span>`).join("")
    + `<span><i style="background:var(--surface-2);border:1px solid var(--rule-bright)"></i> area the department polices</span>`
    + (unmirrored.length ? `<span><i style="border:1px dashed var(--rule-bright)"></i> area the map does not cover</span>` : "");
}

/* Cameras, section 1: the departments' own figures and nothing else. */
const camCaption = (def) => (!def ? "" : /and other cameras/i.test(def) ? "plate readers <b>and other cameras</b>"
  : /LPR cameras only/i.test(def) ? "plate readers only" : esc(def));

function camOfficial(d) {
  const cc = d.camera_changes;
  const changes = Object.fromEntries(cc.per_dept.map((r) => [r.slug, r.official]));
  const listed = d.agencies.filter((a) => a.cameras != null);
  const t = document.getElementById("cam-official-table");
  t.innerHTML = `<thead><tr><th>Department</th><th>County</th><th class="num">Cameras it says it runs</th>`
    + `<th>What the figure counts</th><th>Changes the archive has seen</th><th>Portal</th></tr></thead><tbody>`
    + d.agencies.map((a) => {
      const ch = changes[a.slug] || [];
      return `<tr class="${a.stalled ? "stale" : ""}"><td>${esc(a.name)}</td><td class="muted">${esc(a.county.replace(/ County$/, ""))}</td>`
        + `<td class="num">${a.cameras != null ? fmt(a.cameras) : "not published"}${a.stalled ? `<br><span class="muted">as of ${capDay(a)}</span>` : ""}</td>`
        + `<td>${camCaption(a.camera_def)}${a.camera_tiles && a.camera_tiles.lpr_only != null && a.camera_tiles.total != null ? `<br><span class="muted">plate readers alone: ${fmt(a.camera_tiles.lpr_only)}</span>` : ""}</td>`
        + `<td>${ch.length ? ch.map((c) => `<b>${fmt(c.from)} &rarr; ${fmt(c.to)}</b> on ${dayLabel(c.day)}`).join("<br>") : `<span class="muted">none since ${dayLabel(a.first_read_day)}</span>`}</td>`
        + `<td>${a.portal_url ? `<a href="${esc(a.portal_url)}" rel="noopener">open &#8599;</a>` : ""}</td></tr>`;
    }).join("") + `</tbody>`;

  const total = listed.reduce((n, a) => n + a.cameras, 0);
  const only = listed.filter((a) => /LPR cameras only/i.test(a.camera_def || ""));
  const other = listed.filter((a) => /and other cameras/i.test(a.camera_def || ""));
  const stalled = listed.filter((a) => a.stalled);
  const off = cc.official;
  document.getElementById("find-cam-official").innerHTML =
    `The ${named(listed.map((a) => a.name))} portals list <b>${fmt(total)}</b> cameras between them. `
    + `${named(only.map((a) => a.name), Words)} count plate readers only. ${named(other.map((a) => a.name), Words)} label the figure &ldquo;LPR <b>and other cameras</b>&rdquo;, `
    + `so theirs can include cameras that do not read plates. `
    + `In ${fmt(cc.capture_days)} days of daily reads, `
    + (off.length
      ? `${off.length === 1 ? "one count has" : `${words(off.length)} counts have`} changed: ${esc(listOf(off.map((c) => `${c.name} went from ${fmt(c.from)} to ${fmt(c.to)} on ${dayLabel(c.day)}`)))}. `
      : "no count has changed. ")
    + (stalled.length ? `${esc(listOf(stalled.map((a) => a.name)))}&rsquo;s figure is from its last good read, on ${esc(listOf(stalled.map((a) => capDay(a))))}. ` : "")
    + `No portal says where its cameras are; for that, the next section turns to the volunteer map.`;
}

/* Cameras, section 3: the portal's count against the map's, as a floor.
   The map counts every Flock device inside the line, whoever owns it, with a
   point carrying two directions counted as two the way Flock counts; devices
   recorded as someone else's are set aside first, since the portal cannot be
   counting them. What is left over, either way, is a lower bound. */
function camTogether(d) {
  const cam = d.cameras;
  if (!cam || !cam.available) return;
  const rows = cam.rows;
  const N = rows.length;
  const byAgency = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const elsewhere = (r) => r.flock_devices - r.comparable;
  const isAgency = (name) => /police|public safety|sheriff|\bdps\b|department/i.test(name);
  const namesOf = (r) => listOf(r.other_flock.map((o) => `${o.name} (${o.n})`));
  const lprKnown = (r) => !r.lpr_and_other || r.lpr_only_tile != null;

  const verdict = (r) => {
    const a = byAgency[r.slug] || {};
    if (!r.mirrored) return `<span class="muted">The map does not cover this area.</span>`;
    if (r.portal == null) return `<span class="muted">The portal gives no count.</span>`;
    const m = r.comparable, p = r.portal;
    const asOf = a.stalled ? ` (The portal&rsquo;s figure is as of ${capDay(a)}.)` : "";
    if (m === p) return `The counts agree. That does not prove they are the same cameras.${asOf}`;
    if (m > p) {
      return `<b>At least ${fmt(m - p)} ${plural(m - p, "is", "are")} not the department&rsquo;s.</b> `
        + `The map has ${fmt(m)} that could be its own and it says it runs ${fmt(p)}, so the rest belong to someone else or have since come down.${asOf}`;
    }
    return `<b>At least ${fmt(p - m)} of its cameras ${plural(p - m, "is", "are")} not on the map.</b> `
      + `It says it runs ${fmt(p)} and the map has ${fmt(m)} that could be its own`
      + (lprKnown(r) ? `, so volunteers have not found them all yet.` : `. Volunteers may not have found them all, and its figure can also include cameras that are not plate readers, which this map would not show.`) + asOf;
  };

  const t = document.getElementById("cam-together-table");
  t.innerHTML = `<thead><tr><th>Department</th><th class="num">Portal says</th><th class="num">Flock cameras on the map inside its area</th>`
    + `<th>Recorded as someone else&rsquo;s</th><th>What that tells us</th></tr></thead><tbody>`
    + rows.map((r) => `<tr><td>${esc(r.name)}<br><span class="muted">${esc(r.boundary)}</span></td>`
      + `<td class="num">${fmt(r.portal)}${r.camera_def ? `<br><span class="muted">${camCaption(r.camera_def)}</span>` : ""}</td>`
      + `<td class="num">${r.mirrored ? fmt(r.flock_devices) : "&ndash;"}</td>`
      + `<td>${r.mirrored ? (elsewhere(r) ? esc(namesOf(r)) : `<span class="muted">none</span>`) : ""}</td>`
      + `<td class="verdict">${verdict(r)}</td></tr>`).join("") + `</tbody>`;

  const mapped = rows.filter((r) => r.mirrored && r.portal != null);
  const over = mapped.filter((r) => r.comparable > r.portal);
  const short = mapped.filter((r) => r.comparable < r.portal);
  const equal = mapped.filter((r) => r.comparable === r.portal);
  const unm = rows.filter((r) => !r.mirrored);
  const sumP = mapped.reduce((n, r) => n + r.portal, 0);
  const sumM = mapped.reduce((n, r) => n + r.flock_devices, 0);
  const surplus = over.reduce((n, r) => n + r.comparable - r.portal, 0);
  const recorded = mapped.reduce((n, r) => n + elsewhere(r), 0);
  const missing = short.reduce((n, r) => n + r.portal - r.comparable, 0);
  const owners = {};
  mapped.forEach((r) => r.other_flock.forEach((o) => { owners[o.name] = (owners[o.name] || 0) + o.n; }));
  const ownerList = Object.entries(owners).sort((x, y) => y[1] - x[1]);
  const agencyOwners = ownerList.filter(([n]) => isAgency(n));
  const pv = d.private;
  const privFeeds = pv ? pv.inbound_private.filter((r) => r.category !== "nonprofit") : [];
  const housing = privFeeds.filter((r) => r.category === "residential").length;
  finding("find-cams",
    `Across the ${named(mapped.map((r) => r.name))} departments the map covers, the portals list <b>${fmt(sumP)}</b> cameras and volunteers have mapped `
    + `<b>${fmt(sumM)}</b> Flock cameras inside the same areas. `
    , (recorded ? `Volunteers recorded another owner for ${fmt(recorded)} of those: ${esc(listOf(ownerList.map(([n, k]) => `${n} (${k})`)))}`
      + (agencyOwners.length ? `. ${Words(agencyOwners.length)} of those ${plural(agencyOwners.length, "is", "are")} another police department` : "")
      + `. Setting them aside, ` : "")
    + (over.length ? `the map still holds more than the department says it runs in ${named(over.map((r) => r.name))} places, so at least <b>${fmt(surplus)}</b> more cameras there belong to someone else, or have come down, and have no owner recorded. ` : "")
    + (short.length ? `In ${named(short.map((r) => r.name))} places it holds fewer, so at least <b>${fmt(missing)}</b> of those departments&rsquo; cameras are not mapped yet or are not plate readers. ` : "")
    + (equal.length ? `${esc(listOf(equal.map((r) => r.name)))} ${plural(equal.length, "matches", "match")} exactly. ` : "")
    + (unm.length ? `${esc(listOf(unm.map((r) => r.name)))} ${plural(unm.length, "lies", "lie")} outside the map&rsquo;s coverage. ` : "")
    + (privFeeds.length ? `Who owns that leftover cannot be read from the map. The departments&rsquo; own portals name <b>${fmt(privFeeds.length)}</b> private owners whose cameras they can search, ${fmt(housing)} of them apartment communities and property managers, `
      + `and cameras like theirs stand inside these same areas (<a href="#sec-private" data-tab-link="sharing" data-target="sec-private">see private cameras</a>).` : ""));

  // Why the two can never match exactly, in plain terms.
  const mirroredRows = rows.filter((r) => r.mirrored);
  const defs = {};
  rows.forEach((r) => { if (r.camera_def) (defs[camCaption(r.camera_def)] ||= []).push(r); });
  const multi = mirroredRows.reduce((n, r) => n + r.multi, 0);
  const otherMake = mirroredRows.reduce((n, r) => n + r.other_make, 0);
  const noMake = mirroredRows.reduce((n, r) => n + r.no_make, 0);
  const untagged = mirroredRows.reduce((n, r) => n + r.op_untagged, 0);
  const inside = mirroredRows.reduce((n, r) => n + r.mapped, 0);
  const dups = mirroredRows.reduce((n, r) => n + r.dup, 0);
  const poles = mirroredRows.reduce((n, r) => n + r.poles, 0);
  const otherMakes = (cam.makes_inside || []).filter((m) => m.name !== "Flock Safety");
  document.getElementById("cam-count").innerHTML =
    `<p><b>They count different things.</b> The portal counts the cameras the department operates, wherever they stand. The map counts what volunteers have found inside the department&rsquo;s boundary, whoever owns it. `
    + Object.entries(defs).map(([cap, rs]) => `${named(rs.map((r) => r.name), Words)} ${plural(rs.length, "portal counts", "portals count")} ${cap}`).join("; ") + `.</p>`
    + `<p><b>Only Flock cameras are compared.</b> ${fmt(otherMake)} cameras of another make inside these areas (${esc(listOf(otherMakes.map((m) => `${fmt(m.n)} ${m.name}`)))}) and ${fmt(noMake)} with no make recorded are drawn on the map and left out, because the portal counts Flock devices only.</p>`
    + `<p><b>A pole with two cameras counts as two.</b> Volunteers usually map it as two points, but sometimes as one point facing two ways; that happens on ${fmt(multi)} points here, and each is counted as two, the way Flock counts.</p>`
    + `<p><b>Most owners are blank.</b> ${fmt(untagged)} of the ${fmt(inside)} mapped cameras inside these areas have no owner recorded, and &ldquo;Flock Safety&rdquo; as an owner names the vendor, not the department. Until volunteers fill that in, the map can say how many cameras stand in a city but not how many belong to its police.</p>`
    + `<p><b>Duplicates do not explain the gaps.</b> Of the close pairs of points inside these areas, ${fmt(poles)} face different ways and are two cameras on one pole, and ${fmt(dups)} face the same way and may be one camera drawn twice.</p>`;

  const full = document.getElementById("cam-table");
  full.innerHTML = `<thead><tr><th>Department</th><th class="num">Portal says</th><th class="num">Flock cameras on the map</th>`
    + `<th class="num">Not recorded as someone else&rsquo;s</th><th class="num">Mapped points, any make</th>`
    + `<th class="num">Owner: the department</th><th class="num">Owner: someone else</th><th class="num">No owner</th>`
    + `<th class="num">Two cameras on one pole</th><th class="num">Possible duplicates</th></tr></thead><tbody>`
    + rows.map((r) => (!r.mirrored
      ? `<tr><td>${esc(r.name)}</td><td class="num">${fmt(r.portal)}</td><td colspan="8" class="muted">not covered by the map</td></tr>`
      : `<tr><td>${esc(r.name)}</td><td class="num">${fmt(r.portal)}</td><td class="num">${fmt(r.flock_devices)}</td><td class="num">${fmt(r.comparable)}</td>`
        + `<td class="num">${fmt(r.mapped)}</td><td class="num">${fmt(r.op_agency)}</td><td class="num">${fmt(r.op_other)}</td><td class="num">${fmt(r.op_untagged)}</td>`
        + `<td class="num">${fmt(r.poles)}</td><td class="num">${fmt(r.dup)}</td></tr>`)).join("") + `</tbody>`;
}

/* Cameras, section 4: the two change signals, side by side and never summed. */
function camChanges(d) {
  const cc = d.camera_changes;
  const byAgency = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const recent = cc.recent.slice(0, 12);
  const sinceAdds = cc.added_since, sinceRems = cc.removed_since;
  const editedDepts = [...new Set(cc.recent.map((e) => e.name))];
  const stalled = d.agencies.filter((a) => a.stalled);
  document.getElementById("cam-changes").innerHTML =
    `<div class="cam-col"><h3 class="dep-head">What the portals count</h3>`
    + `<p class="hint">Compared between one day&rsquo;s read and the next, for every department.</p>`
    + (cc.official.length
      ? `<ul class="cam-list">${cc.official.map((c) => `<li><b>${esc(c.name)}</b> ${fmt(c.from)} &rarr; ${fmt(c.to)} cameras <span class="muted">${dayLabel(c.day)}</span></li>`).join("")}</ul>`
      : `<p>No department&rsquo;s count has changed.</p>`)
    + `<p>${Words(cc.official.length)} ${plural(cc.official.length, "change")} in ${fmt(cc.capture_days)} days. Every other department&rsquo;s figure has held steady since its first read`
    + (stalled.length ? `, ${listOf(stalled.map((a) => `${esc(a.name)}&rsquo;s until its last good read on ${capDay(a)}`))}` : "") + `.</p></div>`
    + `<div class="cam-col"><h3 class="dep-head">What the DeFlock map shows</h3>`
    + `<p class="hint">Cameras added to or taken off the map inside these departments&rsquo; areas, dated by the edit.</p>`
    + (recent.length
      ? `<ul class="cam-list">${recent.map((e) => `<li><span class="org ${e.kind === "add" ? "add" : "rem"}">${e.kind === "add" ? "added" : "taken off"}</span> `
        + `<b>${esc(e.name)}</b> ${esc(e.where)} <span class="muted">${dayLabel(e.day)}</span></li>`).join("")}</ul>`
        + (cc.recent.length > recent.length ? `<p class="hint">and ${fmt(cc.recent.length - recent.length)} more on the timeline</p>` : "")
      : `<p>No edits inside these areas since ${dayLabel(cc.since)}.</p>`)
    + `<p>${fmt(sinceAdds)} added and ${fmt(sinceRems)} taken off since ${dayLabel(cc.since)}${editedDepts.length ? `, all in ${esc(listOf(editedDepts))}` : ""}. `
    + (cc.first_edit ? `The map&rsquo;s history inside these areas begins in ${monthYear(cc.first_edit)}, and since then ${fmt(cc.added)} cameras have been added and ${fmt(cc.removed)} taken off.` : "")
    + (cc.no_history.length ? ` ${esc(listOf(cc.no_history))} ${plural(cc.no_history.length, "has", "have")} no map history, because the archive&rsquo;s own read of that area is a daily snapshot` : "")
    + (cc.partial_history.length ? `${cc.no_history.length ? ", and" : ""} ${esc(listOf(cc.partial_history))} ${plural(cc.partial_history.length, "has", "have")} history only for the part of ${plural(cc.partial_history.length, "its", "their")} area the shared map covers` : "")
    + (cc.no_history.length || cc.partial_history.length ? "." : "")
    + `</p></div>`;

  const sinceEdits = sinceAdds + sinceRems;
  finding("find-cam-changes",
    `In the same ${fmt(cc.capture_days)} days the portals changed ${cc.official.length === 1 ? "once" : `${words(cc.official.length)} times`} and the map ${sinceEdits === 1 ? "once" : `${words(sinceEdits)} times`}, and the two should not be read as one record. `
    + `<a href="timeline.html#t=cameras,osm_add,osm_remove&r=all">The timeline</a> shows both, day by day.`,
    `A map edit is often a volunteer finding a camera that has stood for months, fixing a position or clearing a duplicate, not a camera going up or coming down. `
    + `When a portal&rsquo;s count moves, an edit near the same date inside the same area hints at which camera it was, and proves nothing.`);
}

/* 05 - the private side: companies on the network, and which way it runs */

function privateSection(d) {
  const pv = d.private;
  const keys = pv.publishers.inbound;
  const pubOut = pv.publishers.outbound;
  const shortSlug = (sl) => shortName(pv.agency_names[sl]);
  const commercial = pv.inbound_private.filter((r) => r.category !== "nonprofit");
  const nonprofitOut = pv.outbound_private.filter((r) => r.category === "nonprofit");
  const companiesOut = pv.outbound_private.filter((r) => r.category !== "nonprofit");

  /* stat band */
  document.getElementById("private-band").innerHTML = [
    [fmt(commercial.length), "private owners", `whose cameras at least one of the ${named(keys.map((sl) => pv.agency_names[sl]))} departments that publish that list can search`, "cool"],
    [fmt(companiesOut.length), companiesOut.length === 1 ? "company" : "companies", `that can search the cameras of the ${named(pubOut.map((sl) => pv.agency_names[sl]))} departments that publish that list`, "accent"],
    [fmt(nonprofitOut.length), nonprofitOut.length === 1 ? "nonprofit" : "nonprofits",
      nonprofitOut.length ? `that can: ${esc(nonprofitOut.map((r) => r.name.replace(/\s*\[.*\]$/, "")).join(", "))}` : "on the outbound side", ""],
    [fmt(pv.counts.public_nonpolice_out), "other public bodies",
      (() => {
        const k = pv.public_out_kinds;
        const lab = Object.assign({}, d.org_map.kind_labels,
          { public: "dispatch, natural resources, parks, municipalities and the like", unclassified: "matched no rule" });
        return "that can search: " + Object.entries(k).sort((x, y) => y[1] - x[1])
          .map(([kind, n]) => `${(lab[kind] || kind).replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())} ${n}`).join(", ");
      })(), ""],
  ].map(([n, label, note, cls]) =>
    `<div class="stat"><div class="stat-num ${cls}">${n}</div><div class="stat-label">${label}</div><div class="stat-note">${note}</div></div>`).join("");

  /* matrix: operator x department */
  const t = document.getElementById("private-table");
  const groups = {};
  pv.inbound_private.forEach((r) => { (groups[r.category] = groups[r.category] || []).push(r); });
  const order = ["retail", "residential", "health", "nonprofit"].filter((k) => groups[k]);
  t.innerHTML = `<thead><tr><th>Operator</th><th>State</th>`
    + keys.map((sl) => `<th class="tilt">${esc(shortSlug(sl))}</th>`).join("")
    + `<th>On the map</th></tr></thead><tbody>`
    + order.map((cat) =>
      `<tr class="group"><td colspan="${keys.length + 3}">${esc(pv.labels[cat])} &middot; ${groups[cat].length}</td></tr>`
      + groups[cat].map((r) =>
        `<tr><td>${esc(r.name)}</td><td class="muted">${esc(r.state || "")}</td>`
        + keys.map((sl) => `<td class="dots"><i class="${r.depts.includes(sl) ? "on" : ""}"></i></td>`).join("")
        + `<td class="num">${r.osm_cameras ? `${fmt(r.osm_cameras)} cameras` : `<span class="muted">not tagged</span>`}</td></tr>`).join("")
    ).join("") + `</tbody>`;
  [...t.querySelectorAll("td.dots")].forEach((td, i) => {
    const row = td.closest("tr"); const name = row.firstChild.textContent;
    const sl = keys[i % keys.length];
    hover(td, `<b>${esc(name)}</b><br>${td.firstChild.classList.contains("on")
      ? `${esc(pv.agency_names[sl])} can search its cameras` : `not on ${esc(pv.agency_names[sl])}&rsquo;s list`}`);
  });

  /* finding */
  const lead = pv.per_dept[0];
  // "None" only for a department that publishes the list; one that does not
  // publish it is not a department with no private feeds.
  const none = pv.per_dept.filter((r) => !r.private_feeds && keys.includes(r.slug));
  const unpublished = d.agencies.filter((a) => !keys.includes(a.slug));
  const residential = (groups.residential || []).length;
  const retail = (groups.retail || []).length;
  const mapped = pv.inbound_private.filter((r) => r.osm_cameras);
  finding("find-private",
    `<b>${fmt(commercial.length)}</b> private owners appear on the lists of cameras these departments can search: `
    + `<b>${fmt(residential)}</b> apartment communities and property managers, and ${fmt(retail)} retail or commercial ${plural(retail, "company", "companies")}. `
    + (companiesOut.length ? `${fmt(companiesOut.length)} ${plural(companiesOut.length, "company", "companies")} can also search police cameras. `
      : `None appear the other way: on the ${named(pubOut.map((sl) => pv.agency_names[sl]))} portals that publish who can search their cameras, no company can. `)
    , `<b>${esc(lead.name)}</b> can search the most private owners&rsquo; cameras (${fmt(lead.private_feeds)})`
    + (none.length ? `; ${esc(listOf(none.map((r) => r.name)))} ${plural(none.length, "lists", "list")} none` : "")
    + (unpublished.length ? `, and ${esc(listOf(unpublished.map((a) => a.name)))} ${plural(unpublished.length, "does", "do")} not publish this list` : "") + `. `
    + (mapped.length ? `Only ${mapped.length === 1 ? "one of these owners" : `${words(mapped.length)} of these owners`}, ${esc(listOf(mapped.map((r) => r.name)))}, `
      + `can be found by name on the DeFlock map, which says more about how rarely volunteers record an owner than about where the cameras are. ` : "")
    + (nonprofitOut.length
      ? `The one organization outside government that can search the police cameras is ${esc(listOf(nonprofitOut.map((r) => r.name.replace(/\s*\[.*\]$/, ""))))}, a nonprofit.`
      : ""));

  /* OSM operators */
  const ot = document.getElementById("osm-op-table");
  const PRIV = new Set(["retail", "residential", "health", "nonprofit"]);
  const priv = pv.osm_operators.filter((o) => PRIV.has(o.category));
  const pub = pv.osm_operators.filter((o) => !PRIV.has(o.category));
  ot.innerHTML = `<thead><tr><th>Owner recorded on the map</th><th class="num">Cameras</th><th>Where</th><th>On any department&rsquo;s list</th></tr></thead><tbody>`
    + priv.map((o) => {
      const where = o.where.map((w) => `${w.slug ? esc(shortSlug(w.slug)) : "outside these departments&rsquo; areas"} ${w.n}`).join(", ");
      return `<tr><td>${esc(o.name)}<br><span class="muted">${esc(pv.labels[o.category] || o.category)}</span></td>`
        + `<td class="num">${fmt(o.n)}</td><td>${where}</td>`
        + `<td>${o.listed.length ? `<span class="mark yes">● ${esc(o.listed.join(", "))}</span>` : `<span class="mark no">○ no list names it</span>`}</td></tr>`;
    }).join("")
    + `<tr><td colspan="4" class="muted">${fmt(pub.length)} more owners recorded on the map are police or other agencies, or entries that could not be read `
    + `(${esc(pub.map((o) => o.name).slice(0, 4).join(", "))}${pub.length > 4 ? ", and others" : ""}).</td></tr>`
    + `</tbody>`;

  /* public non-police bodies with query access */
  const kindLabel = Object.assign({ other: "Other public body", unclassified: "Matched no rule", public: "Public body" }, d.org_map.kind_labels);
  document.getElementById("tbl-public-out").appendChild(
    table(pv.public_nonpolice_out.map((r) => [
      r.name, kindLabel[r.kind] || r.kind, r.state || "",
      r.depts.map((sl) => shortSlug(sl)).join(", "),
    ]), ["Organization", "Kind", "State", "Can search the cameras of"]));
}

// Served, the page fetches flock.json. As a file:// bundle it links
// flock-data.js, which assigns window.FLOCK_DATA. Prefer the global so one
// app.js covers both, and keep the fetch so a Worker deployment needs no change.
function loadPayload(name, url) {
  if (window[name]) return Promise.resolve(window[name]);
  return fetch(url).then((r) => r.json());
}

/* ------------------------------------------------------------------ */
/* Overview tab: how current each department is, and what the latest read
   changed. Everything here is rendered from figures the build bucketed to
   the local day; the browser does no date arithmetic of its own. */

function overviewSection(d) {
  const sc = d.scope, td = d.today;
  const byAgency = Object.fromEntries(d.agencies.map((a) => [a.slug, a]));
  const t = document.getElementById("fresh-table");
  const status = (a) => {
    if (!a.captured_at) return `<span class="mark no">&#9675; never read</span>`;
    if (a.stalled) return `<span class="mark no">&#9679; no new data since ${capDay(a)}</span>`;
    if (cityFile(a) && a.days_behind > 1) return `<span class="mark no">&#9679; ${a.days_behind} days behind</span>`;
    if (a.days_behind === 1) return `<span class="mark">&#9681; a day behind</span>`;
    return `<span class="mark yes">&#9679; current</span>`;
  };
  t.innerHTML = `<thead><tr><th>Department</th><th>County</th><th>Last good read</th><th class="num">New searches it found</th>`
    + `<th>Last day with anything new</th><th>Date the portal printed</th><th>Status</th><th>Portal</th></tr></thead><tbody>`
    + d.agencies.map((a) => `<tr class="${a.stalled ? "stale" : ""}">`
      + `<td><button type="button" class="dept-link" data-slug="${esc(a.slug)}">${esc(a.name)}</button></td>`
      + `<td class="muted">${esc(a.county.replace(/ County$/, ""))}</td>`
      + `<td>${a.captured_at ? `${dayLabel(a.captured_day)} ${a.captured_at.slice(11, 16)} UTC` : "never"}</td>` // leak-linter:allow (capture stamp, not a schedule)
      + `<td class="num">${a.captured_at ? (a.new_rows_last_read ? `+${fmt(a.new_rows_last_read)}` : "0") : ""}</td>`
      + `<td>${a.last_new_day ? dayLabel(a.last_new_day) : `<span class="muted">none yet</span>`}</td>`
      + `<td>${a.portal_updated ? dayLabel(a.portal_updated) : `<span class="muted">not read</span>`}</td>`
      + `<td>${status(a)}</td>`
      + `<td>${a.portal_url ? `<a href="${esc(a.portal_url)}" rel="noopener">open &#8599;</a>` : ""}</td></tr>`).join("") + `</tbody>`;
  t.querySelectorAll(".dept-link").forEach((btn) => btn.addEventListener("click", () => {
    openProfile(btn.dataset.slug);
    document.getElementById("sec-profile").scrollIntoView({ behavior: "smooth", block: "start" });
  }));

  const stalled = d.agencies.filter((a) => a.stalled);
  const behindFile = d.agencies.filter((a) => cityFile(a) && a.days_behind > 1 && !a.stalled);
  const quiet = d.agencies.filter((a) => a.captured_day === sc.last_capture && !a.new_rows_last_read && !behindFile.includes(a));
  const newest = [...d.agencies].filter((a) => a.captured_day === sc.last_capture && a.new_rows_last_read)
    .sort((a, b) => b.new_rows_last_read - a.new_rows_last_read);
  document.getElementById("find-fresh").innerHTML =
    `The latest read, on ${dayLabel(sc.last_capture)}, captured <b>${named(td.captured.map((sl) => d.agencies.find((a) => a.slug === sl).name))}</b> of the ${words(d.agencies.length)} portals. `
    + (stalled.length
      ? `${esc(listOf(stalled.map((a) => a.name)))} ${plural(stalled.length, "has", "have")} returned no new data since ${esc(listOf(stalled.map((a) => capDay(a))))}; the note below says what that means. `
      : "")
    + (behindFile.length
      ? `${esc(listOf(behindFile.map((a) => `${a.name} is ${a.days_behind} days behind`)))}, because ${plural(behindFile.length, "its audit comes", "their audits come")} from a monthly city file rather than the portal; the note below says what that means. `
      : "")
    + (newest.length ? `The most new searches came from <b>${esc(newest[0].name)}</b> (${fmt(newest[0].new_rows_last_read)})` : "No portal had new searches in the latest read")
    + (quiet.length ? `, and ${esc(listOf(quiet.map((a) => a.name)))} ${plural(quiet.length, "was", "were")} read and had nothing new.` : ".")
    + ` A portal with nothing new that day is normal for a small department; its status stays current.`;
  const note = document.getElementById("stalled-note");
  if (stalled.length || behindFile.length) {
    const named = [...stalled, ...behindFile];
    note.hidden = false;
    note.innerHTML = `<h4>${named.length === 1 ? `About ${esc(named[0].name)}` : "Departments that are behind"}</h4>`
      + stalled.map((a) => `<p>${stalledText(a)}</p>`).join("")
      + behindFile.map((a) => `<p>${cityFileText(a)}</p>`).join("");
  }

  const addDepts = [...new Set(td.changes.filter((c) => c.added.length).map((c) => c.name))];
  const remDepts = [...new Set(td.changes.filter((c) => c.removed.length).map((c) => c.name))];
  const missed = td.not_captured.map((s) => byAgency[s]);
  document.getElementById("today-band").innerHTML = [
    [fmt(td.new_rows), plural(td.new_rows, "new search", "new searches"), `found by the ${dayLabel(td.day)} read`, "cool"],
    [`${td.captured.length} of ${d.agencies.length}`, "portals captured",
      missed.length ? `none from ${esc(listOf(missed.map((a) => `${a.name} since ${capDay(a)}`)))}` : "every portal answered", ""],
    [fmt(td.added), plural(td.added, "organization added", "organizations added"), addDepts.length ? `to sharing lists at ${esc(listOf(addDepts))}` : "to any sharing list", ""],
    [fmt(td.removed), plural(td.removed, "organization dropped", "organizations dropped"),
      (remDepts.length ? `from sharing lists at ${esc(listOf(remDepts))}; ` : "")
      + (td.departures.length ? `${words(td.departures.length)} dropped by several departments at once` : "none dropped by several departments at once"), "accent"],
  ].map(([n, label, note2, cls]) =>
    `<div class="stat"><div class="stat-num ${cls}">${n}</div><div class="stat-label">${label}</div><div class="stat-note">${note2}</div></div>`).join("");
  document.getElementById("today-list").innerHTML = td.changes.length
    ? td.changes.map((c) => `<div class="ev"><b>${esc(c.name)}</b> <span class="muted">${c.direction === "outbound" ? "who can search its cameras" : "whose cameras it can search"}</span>`
      + (c.added.length ? ` <span class="org add">+${c.added.length}</span> ${esc(c.added.slice(0, 6).join(", "))}${c.added.length > 6 ? ", &hellip;" : ""}` : "")
      + (c.removed.length ? ` <span class="org rem">&minus;${c.removed.length}</span> ${esc(c.removed.slice(0, 6).join(", "))}${c.removed.length > 6 ? ", &hellip;" : ""}` : "") + `</div>`).join("")
    : `<p class="hint">No sharing list changed in the latest read${td.faults ? `; ${words(td.faults)} capture ${plural(td.faults, "fault")} recorded` : ""}.</p>`;
}

/* The section bar. The page is one scroll: the groups of sections in
   reading order, and a bar pinned to the top that marks the group in view and
   scrolls to a group when one is picked. Until 2026-11-10 each entry was a tab
   that hid every other group, so scrolling to the end of one went nowhere.
   The hash names the group in view, so a link still opens on it; a section's
   own id works as a hash too. */
const TABS = [
  ["overview", "Overview", ""],
  ["sharing", "Who Can Search", "Each department chooses which outside agencies may search its cameras. These are the lists as they stand today."],
  ["changes", "Changes", "What has moved since the archive began: the size of the national network, the organizations these departments have dropped, and every edit to a sharing list."],
  ["searches", "Searches", "Every search an officer runs is logged on the portal. This is what the logs add up to."],
  ["cameras", "Cameras", "How many cameras each department says it runs, and where volunteers have found them."],
  ["sources", "Scores and Sources", "How the departments compare, and where every figure on this page comes from."],
];
// Links made before the Sources group replaced the Portals tab still land.
const LEGACY_TABS = { portals: "sources" };
function tabs() {
  const nav = document.getElementById("tabs");
  const sections = [...document.querySelectorAll("section[data-tab]")];
  const valid = new Set(TABS.map((t) => t[0]));
  const smooth = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
  // Each group after the first opens under its name and one line on what it
  // holds; the first is the page's own opening.
  const heads = {};
  TABS.forEach(([key, label, lead]) => {
    const first = sections.find((s) => s.dataset.tab === key);
    if (!first) return;
    if (!lead) { heads[key] = first; return; }
    const h = document.createElement("div");
    h.className = "group-head"; h.id = `group-${key}`; h.dataset.group = key;
    h.innerHTML = `<h2>${esc(label)}</h2><p>${esc(lead)}</p>`;
    first.parentNode.insertBefore(h, first);
    heads[key] = h;
  });
  const mark = (key) => nav.querySelectorAll("button").forEach((b) => {
    if (b.dataset.tab === key) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
  });
  const topOf = (node) => node.getBoundingClientRect().top + window.scrollY - nav.offsetHeight;
  // The group in view is the last one whose start has passed under the bar.
  // At the very bottom of the page it is the last group, however short.
  const inView = () => {
    const line = window.scrollY + nav.offsetHeight + 24;
    let key = TABS[0][0];
    TABS.forEach(([k]) => { if (heads[k] && heads[k].getBoundingClientRect().top + window.scrollY <= line) key = k; });
    if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) key = TABS[TABS.length - 1][0];
    return key;
  };
  let shown = null, ticking = false;
  const spy = () => {
    ticking = false;
    const key = inView();
    if (key === shown) return;
    const first = shown === null;
    shown = key; mark(key);
    // The address follows the reader, except on a first look at the top of
    // the page, which keeps the plain address it was opened on.
    if (!first || location.hash) history.replaceState(null, "", `#${key}`);
  };
  const go = (key, target) => {
    const node = target || heads[key];
    if (!node) return;
    window.scrollTo({ top: key === TABS[0][0] && !target ? 0 : topOf(node), behavior: smooth() });
  };
  TABS.forEach(([key, label]) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.tab = key; b.textContent = label;
    b.addEventListener("click", () => go(key));
    nav.appendChild(b);
  });
  // The timeline is its own page; the bar links to it the same way on both.
  const tl = document.createElement("a");
  tl.href = "timeline.html"; tl.className = "tab-page"; tl.innerHTML = "Timeline &#8599;";
  nav.appendChild(tl);
  document.querySelectorAll("[data-tab-link]").forEach((a) => a.addEventListener("click", (e) => {
    e.preventDefault();
    go(a.dataset.tabLink, a.dataset.target && document.getElementById(a.dataset.target));
  }));
  // A hash is a group, an old tab name, or a section's own id.
  const fromHash = (behavior) => {
    const h = location.hash.slice(1);
    const key = LEGACY_TABS[h] || h;
    const node = valid.has(key) ? (key === TABS[0][0] ? null : heads[key]) : sections.find((s) => s.id === h);
    if (node) window.scrollTo({ top: topOf(node), behavior });
  };
  window.addEventListener("hashchange", () => fromHash(smooth()));
  window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(spy); } }, { passive: true });
  window.addEventListener("resize", spy);
  fromHash("auto");
  spy();
}

/* Sources: every portal the archive reads, with a link to the live page and to
   the archive's own copy, so any figure can be checked against its file. */
function sourcesSection(d) {
  const t = document.getElementById("sources-table");
  const host = (u) => u.replace(/^https?:\/\//, "");
  const ok = d.agencies.filter((a) => !a.stalled);
  const stalled = d.agencies.filter((a) => a.stalled);
  t.innerHTML = `<thead><tr><th>Department</th><th>County</th><th>Live portal, at ${esc(host(d.portal_home).replace(/\/$/, ""))}</th><th>Every copy the archive kept, on GitHub</th>`
    + `<th>First read</th><th>Last good read</th><th>Status</th></tr></thead><tbody>`
    + d.agencies.map((a) => `<tr class="${a.stalled ? "stale" : ""}">`
      + `<td>${esc(a.name)}</td><td class="muted">${esc(a.county.replace(/ County$/, ""))}</td>`
      + `<td>${a.portal_url ? `<a href="${esc(a.portal_url)}" rel="noopener">/${esc(a.portal_url.replace(/^.*\//, ""))} &#8599;</a>` : `<span class="muted">not recorded</span>`}</td>`
      + `<td><a href="${esc(a.archive_url)}" rel="noopener">${esc(`${a.county_key}/${a.slug}`)} &#8599;</a></td>`
      + `<td>${a.first_read_day ? dayLabel(a.first_read_day) : ""}</td>`
      + `<td>${capDay(a)}</td>`
      + `<td>${a.stalled ? `<span class="mark no">&#9679; no new data since ${capDay(a)}</span>` : `<span class="mark yes">&#9679; read daily</span>`}</td></tr>`).join("")
    + `</tbody>`;
  document.getElementById("find-sources").innerHTML =
    `The archive reads ${words(d.agencies.length)} portals in ${words(d.counties.length)} counties once a day. `
    + `${Words(ok.length)} ${plural(ok.length, "was", "were")} captured on ${dayLabel(d.scope.last_capture)}. `
    + stalled.map((a) => stalledText(a)).join(" ");
  document.getElementById("sources-more").innerHTML =
    `The whole archive is public at <a href="${esc(d.archive_repo)}" rel="noopener">${esc(host(d.archive_repo))}</a>, `
    + `one folder per county, and Flock lists every published portal at <a href="${esc(d.portal_home)}" rel="noopener">${esc(host(d.portal_home))}</a>. `
    + `The camera map is drawn from <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap</a>, `
    + `the same data <a href="https://deflock.me" rel="noopener">DeFlock</a> maps, and not from any portal.`
    + (d.scope.waiting.length ? ` ${Words(d.scope.waiting.length)} more Michigan counties (${esc(listOf(d.scope.waiting))}) have a folder in the archive and no department publishing a portal it can read yet.` : "");
}

loadPayload("FLOCK_DATA", "flock.json")
  .then((d) => {
    // Each section renders on its own, so one data edge case in one chart
    // cannot blank every section after it. A failure still reaches the
    // console, which the headless gate treats as a failed build.
    const steps = [
      ["masthead", masthead], ["county band", countyBand], ["scorecard", scorecardSection], ["profile", profilePanel], ["overview", overviewSection],
      ["reach", mapChart], ["map", geoMap], ["org search", orgSearch], ["cameras", camerasSection], ["camera counts", camOfficial], ["camera comparison", camTogether], ["camera changes", camChanges],
      ["private", privateSection], ["sources", sourcesSection], ["sharing", sharingChart], ["exposure", exposureSection], ["trends", trendsChart],
      ["changes", changesList], ["dropped", droppedTable], ["radius", radiusChart], ["reason", offenseChart], ["posture", postureSection],
      ["rhythm", heatChart], ["transparency", transparencySection], ["network", networkSize], ["footer", footerNotes],
    ];
    steps.forEach(([name, fn]) => { try { fn(d); } catch (e) { console.error(`section ${name} failed`, e); } });
    ["net-limit", "user-column", "one-way", "policy-practice"].forEach(foldCallout);
    tabs();
    watchTables();
  })
  .catch((err) => {
    document.body.insertAdjacentHTML("afterbegin",
      `<pre style="padding:2rem;color:#c08a10">This build is missing its data file.\n\n${err}</pre>`);
  });
