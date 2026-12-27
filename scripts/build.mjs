// Builds everything people see: the README graph, the company fold-outs and docs/index.html.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { COMPANIES, load, logos } from "./lib.mjs";
import "./readme.mjs";

const at = p => new URL(`../${p}`, import.meta.url);
const { updated, geminiUpdated, days, models } = load();
const DAY = 864e5, time = s => Date.parse(`${s}T12:00:00Z`);
const n = v => +v.toFixed(1), sum = xs => xs.reduce((a, b) => a + b, 0);
const short = v => v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e7 ? `${Math.round(v / 1e6)}M` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}K`;
const date = (t, o) => new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
const THEMES = { light: { bg: "#ffffff", fg: "#1f2328", mute: "#59636e", rule: "#d1d9e0" }, dark: { bg: "#0d1117", fg: "#f0f6fc", mute: "#9198a1", rule: "#30363d" } };

// --- docs/index.html ---
const start = days[0].date, index = s => Math.round((time(s) - time(start)) / DAY), length = index(updated) + 1;
const data = {
  start, length, gemini: index(geminiUpdated),
  companies: COMPANIES.map(({ id, name, color }) => ({ id, name, color, logo: logos[id] })),
  models: models.map(({ id, name, company, color, counts, estimated }) => ({ id, name, company, color, counts, estimated, days: days.filter(d => d.by[id]).map(d => [index(d.date), ...d.by[id]]) })),
};
mkdirSync(at("docs"), { recursive: true });
writeFileSync(at("docs/index.html"), readFileSync(at("scripts/page.html"), "utf8").replace("/*DATA*/", () => JSON.stringify(data).replaceAll("<", "\\u003c")));

// --- one still graph per company and time frame, for the README fold-outs ---
const since = c => c.id !== "anthropic" ? days.find(d => models.some(m => m.company === c.id && d.by[m.id])).date : "2026-06-01";
const ranges = c => ({ "7d": 7, "30d": 30, all: Math.round((time(updated) - time(since(c))) / DAY) + 1 });
function fold(company, count, t) {
  const W = 724, X0 = 150, TALL = 150, STEP = 30, first = time(updated) - (count - 1) * DAY;
  const at = d => Math.round((time(d.date) - first) / DAY), x = i => X0 + i / (count - 1) * (W - X0);
  const rows = models.filter(m => m.company === company.id).map(m => {
    const daily = Array(count).fill(0);
    for (const d of days) if (d.by[m.id] && at(d) >= 0) daily[at(d)] += d.by[m.id][0];
    return { ...m, daily, total: sum(daily) };
  }).filter(r => r.total > 0).sort((a, b) => b.total - a.total);
  const head = `<text x="0" y="24" font-size="22" font-weight="700" fill="${t.fg}">${rows.some(r => r.estimated) ? "about " : ""}${short(sum(rows.map(r => r.total)))}<tspan font-size="14" font-weight="400" fill="${t.mute}">  ${count > 31 ? `since ${date(time(since(company)), company.id !== "anthropic" ? { month: "long", year: "numeric" } : { month: "long" })}, by week` : `last ${count} days`}</tspan></text>`;
  // Same drawing as the page: weekly blocks for long ranges, square-root heights so quiet weeks show.
  for (const r of rows) {
    r.weeks = [];
    if (count > 31) for (let e = count - 1; e >= 0; e -= 7) r.weeks.unshift([Math.max(0, e - 6), e, sum(r.daily.slice(Math.max(0, e - 6), e + 1))]);
  }
  const high = v => v ? Math.max(1.5, Math.sqrt(v / peak) * TALL) : 0, edge = d => Math.min(W, Math.max(X0, x(d)));
  const shape = (r, y) => count > 31 ? r.weeks.map(([p, q, v]) => `H${n(edge(p - .5))}V${n(y - high(v))}H${n(edge(q + .5) - 1)}V${y}`).join("") : r.daily.map((v, d) => `L${n(x(d))} ${n(y - high(v))}`).join("");
  const peak = Math.max(1, ...rows.flatMap(r => count > 31 ? r.weeks.map(w => w[2]) : r.daily)), base = i => TALL + 36 + i * STEP, end = rows.length ? base(rows.length - 1) : 40, H = end + 28;
  const body = rows.map((r, i) => `<path d="M${X0} ${base(i)}H${W}" stroke="${t.rule}"/><text x="0" y="${base(i)}" font-size="13.5" fill="${t.fg}">${r.name} <tspan fill="${t.mute}">${short(r.total)}</tspan></text>` +
    `<path d="M${X0} ${base(i)}${shape(r, base(i))}V${base(i)}Z" fill="${r.color}" stroke="${t.bg}" stroke-width=".8" stroke-linejoin="round"/>`).join("");
  const step = count <= 7 ? 1 : 7;
  let axis = "";
  const tick = (i, s, a) => { axis += `<text x="${n(x(i))}" y="${end + 21}" font-size="12" text-anchor="${a}" fill="${t.mute}">${s}</text>`; };
  if (count > 31) { for (let i = 0; i < count - 32; i++) { const d = new Date(first + i * DAY); if (d.getUTCDate() === 1 && (count < 300 || d.getUTCMonth() % 2 === 0)) tick(i, count >= 300 && d.getUTCMonth() === 0 ? d.getUTCFullYear() : date(d, { month: "short" }).slice(0, 3), i ? "middle" : "start"); } tick(count - 1, date(time(updated), { day: "numeric", month: "short" }), "end"); }
  else for (let i = count - 1; i >= 0; i -= step) tick(i, date(first + i * DAY, { day: "numeric", month: "short" }), i === count - 1 ? "end" : i === 0 ? "start" : "middle");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" role="img" aria-label="${company.name}: ${rows.map(r => `${r.name} ${short(r.total)}`).join(", ") || "no use"}">${head}${body}${rows.length ? axis : ""}</svg>\n`;
}
mkdirSync(at("assets/companies"), { recursive: true });
for (const c of COMPANIES.filter(c => ["anthropic", "openai", "google"].includes(c.id))) for (const [name, t] of Object.entries(THEMES)) {
  const mine = models.filter(m => m.company === c.id), all = (mine.some(m => m.estimated) ? "about " : "") + short(sum(mine.map(m => m.tokens)));
  writeFileSync(at(`assets/companies/${c.id}-${name}.svg`), `<svg xmlns="http://www.w3.org/2000/svg" width="260" height="28" viewBox="0 0 260 28" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" role="img" aria-label="${c.name} ${all}"><g transform="translate(0 3) scale(.92)" fill="${c.color}" fill-rule="evenodd">${logos[c.id].map(d => `<path d="${d}"/>`).join("")}</g><text x="34" y="20" font-size="17" font-weight="600" fill="${t.fg}">${c.name} <tspan font-weight="400" fill="${t.mute}">${all}</tspan></text></svg>\n`);
  for (const [range, count] of Object.entries(ranges(c))) writeFileSync(at(`assets/companies/${c.id}-${range}-${name}.svg`), fold(c, count, t));
}
console.log(`built page (${Math.round(readFileSync(at("docs/index.html")).length / 1024)} KB) and fold-outs`);
