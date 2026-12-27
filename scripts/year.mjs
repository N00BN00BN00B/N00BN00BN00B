// Draws assets/year-{light,dark}.svg from data/usage.json: tokens per day, one ridge per model.
// On load the year plays from left to right while the total counts up, then it stays still.
import { writeFileSync } from "node:fs";
import { load } from "./lib.mjs";

const { updated, models, modelCount, tools, days } = load();
const W = 724, X0 = 138, FIRST = 292, STEP = 33, TALL = 268, PLAY = 6, FRAMES = 90;
const START = "2026-06-01"; // real daily use starts here; earlier tokens only count in the totals
const THEMES = {
  light: { bg: "#ffffff", fg: "#1f2328", mute: "#59636e", rule: "#d1d9e0" },
  dark: { bg: "#0d1117", fg: "#f0f6fc", mute: "#9198a1", rule: "#30363d" },
};
// Opus gets hotter with every release.
const FAMILIES = [
  ["Opus 5.5", /^claude-opus-5-5/, "#f2703a"],
  ["Opus 5", /^claude-opus-5$/, "#cf4433"],
  ["Fable 5", /^claude-fable/, "#a83c74"],
  ["Opus 4.8", /^claude-opus-4-8/, "#8f2f3f"],
  ["GPT", /^gpt-/, "#2fa58c"],
  ["Opus 5.6", /^claude-opus-5-6/, "#f7b23b"],
  ["Sonnet, Haiku", /^claude-(sonnet|haiku)/, "#6f4f96"],
];

const n = v => +v.toFixed(1);
const sum = xs => xs.reduce((a, b) => a + b, 0);
const full = v => Math.round(v).toLocaleString("en-US");
const short = v => v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : `${Math.round(v / 1e6)}M`;
const DAY = 864e5;
const time = s => Date.parse(`${s}T12:00:00Z`);
const index = s => Math.round((time(s) - time(START)) / DAY);
const date = (t, o) => new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });

const span = index(updated);
const x = d => X0 + d / span * (W - X0);
const rows = FAMILIES.map(([name, test, color]) => {
  const daily = Array(span + 1).fill(0);
  let total = 0;
  for (const d of days) for (const [id, [v]] of Object.entries(d.by)) if (test.test(id)) {
    total += v;
    if (index(d.date) >= 0) daily[index(d.date)] += v;
  }
  return { name, color, daily, total };
}).sort((a, b) => b.total - a.total);
const total = sum(days.map(d => d.tokens));
const peak = Math.max(...rows.flatMap(r => r.daily));
const best = days.reduce((a, b) => b.tokens > a.tokens ? b : a);

function year(t) {
  const base = i => FIRST + i * STEP, end = base(rows.length - 1), H = end + 28;
  let ridges = "", still = "", axis = "";
  rows.forEach((r, i) => {
    const y = base(i);
    still += `<path d="M${X0} ${y}H${W}" stroke="${t.rule}"/><text x="0" y="${y}" font-size="13.5" fill="${t.fg}">${r.name} <tspan fill="${t.mute}">${short(r.total)}</tspan></text>`;
    // Straight lines between days: every point is a real day, nothing is smoothed.
    ridges += `<path d="M${X0} ${y}${r.daily.map((v, d) => `L${n(x(d))} ${n(y - v / peak * TALL)}`).join("")}V${y}Z" fill="${r.color}" stroke="${t.bg}" stroke-width=".8" stroke-linejoin="round"/>`;
  });
  for (const d = new Date(time(START)); d.getTime() <= time(updated); d.setUTCMonth(d.getUTCMonth() + 1)) {
    const gx = x((d.getTime() - time(START)) / DAY);
    if (gx < W - 100) axis += `<text x="${n(gx)}" y="${end + 21}" font-size="12" fill="${t.mute}">${date(d, { month: "short" }).slice(0, 3)}</text>`;
  }
  axis += `<text x="${W}" y="${end + 21}" font-size="12" text-anchor="end" fill="${t.mute}">${date(time(updated), { day: "numeric", month: "short" })}</text>`;

  const at = d => sum(days.filter(e => index(e.date) <= d).map(e => e.tokens));
  const big = (cls, v, extra = "") => `<text class="${cls}" x="-2" y="58" font-size="62" font-weight="700" letter-spacing="-2" fill="${t.fg}"${extra}>${v}</text>`;
  const frames = Array.from({ length: FRAMES }, (_, i) => big("f", short(at(i / FRAMES * span)), ` style="animation-delay:${(i * PLAY / FRAMES).toFixed(3)}s"`)).join("");
  const shell = tools.find(d => d[0] === "shell commands")[1];
  const lines = [
    `tokens through ${modelCount} models`,
    `${full(sum(models.filter(m => !m.estimated).map(m => m.requests)))} requests, ${full(shell)} shell commands`,
    `$${full(sum(models.map(m => m.usd)))} if i paid API prices`,
    `${full(sum(models.filter(m => m.estimated).map(m => m.requests)))} prompts to gemini`,
  ].map((s, i) => `<text x="0" y="${86 + i * 22}" font-size="15" fill="${i ? t.mute : t.fg}">${s}</text>`).join("");

  const css = "text{font-variant-numeric:tabular-nums}.f,.head{opacity:0}" +
    "@media (prefers-reduced-motion:no-preference){" +
    `.wipe{transform-origin:${X0}px 0;animation:wipe ${PLAY}s linear}` +
    `.f{animation:on ${(PLAY / FRAMES).toFixed(3)}s step-end}` +
    `.total{animation:off ${PLAY}s step-end}.note{animation:off ${PLAY}s step-end}` +
    `.head{animation:head ${PLAY}s linear}}` +
    "@keyframes wipe{from{transform:scaleX(0)}}" +
    "@keyframes on{0%,100%{opacity:1}}" +
    "@keyframes off{0%{opacity:0}100%{opacity:1}}" +
    `@keyframes head{from{opacity:1;transform:translateX(${X0 - W}px)}to{opacity:1;transform:none}}`;
  const bx = x(index(best.date));
  const by = Math.min(...rows.map((r, i) => base(i) - r.daily[index(best.date)] / peak * TALL));
  const note = `<g class="note" font-size="13"><text x="${n(bx + 9)}" y="${n(by + 10)}" font-weight="600" fill="${t.fg}">${short(best.tokens)} in a day</text>` +
    `<text x="${n(bx + 9)}" y="${n(by + 27)}" fill="${t.mute}">${date(time(best.date), { day: "numeric", month: "long" })}</text></g>`;
  const label = `${short(total)} AI tokens. Per model: ${rows.map(r => `${r.name} ${short(r.total)}`).join(", ")}.`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif" role="img" aria-label="${label}"><style>${css}</style>` +
    `<clipPath id="w"><rect class="wipe" x="${X0}" y="0" width="${W - X0}" height="${H}"/></clipPath>${still}${axis}<g clip-path="url(#w)">${ridges}</g>` +
    `<path class="head" d="M${W - 0.5} 186V${end}" stroke="${t.fg}"/>${frames}${big("total", short(total))}${lines}${note}</svg>\n`;
}

for (const [name, t] of Object.entries(THEMES)) writeFileSync(new URL(`../assets/year-${name}.svg`, import.meta.url), year(t));
console.log(`${short(total)} tokens, best day ${best.date} ${short(best.tokens)}`);
