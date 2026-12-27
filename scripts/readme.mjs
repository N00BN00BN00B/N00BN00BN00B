// Draws the top of the README to match docs/index.html: the total, the tabs and one row of weekly blocks per company.
// A README can't run code, so every tab is its own picture that links to the page.
// On load the blocks grow from left to right while the total counts up, then everything stays still.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { COMPANIES, load, logos } from "./lib.mjs";

const { updated, models, modelCount, tools, days } = load();
const PAGE = "https://n00bn00bn00b.github.io/N00BN00BN00B/";
const PLAY = 3.2, FRAMES = 60;
const THEMES = { light: { bg: "#ffffff", fg: "#1f2328", mute: "#59636e", rule: "#d1d9e0" }, dark: { bg: "#0d1117", fg: "#f0f6fc", mute: "#9198a1", rule: "#30363d" } };
const SIZES = {
  wide: { W: 846, X0: 158, TALL: 270, STEP: 34, font: 15, small: 13, every: 1 },
  phone: { W: 400, X0: 132, TALL: 170, STEP: 32, font: 14, small: 13, every: 3 },
};
const FONT = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;

const DAY = 864e5, time = s => Date.parse(`${s}T12:00:00Z`);
const n = v => +v.toFixed(1), sum = xs => xs.reduce((a, b) => a + b, 0);
const full = v => Math.round(v).toLocaleString("en-US");
const short = v => v >= 1e9 ? `${(v / 1e9).toFixed(2)}B` : v >= 1e7 ? `${Math.round(v / 1e6)}M` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : `${Math.round(v / 1e3)}K`;
const date = (t, o) => new Date(t).toLocaleDateString("en-GB", { timeZone: "UTC", ...o });
const svg = (W, H, label, css, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" ${FONT} role="img" aria-label="${label}">${css ? `<style>${css}</style>` : ""}${body}</svg>\n`;

// Weeks are counted back from the last day, so the newest block is always a whole week.
const last = time(updated), weeks = Math.ceil(((last - time(days[0].date)) / DAY + 1) / 7);
const week = s => weeks - 1 - Math.floor((last - time(s)) / DAY / 7);
const owner = new Map(models.map(m => [m.id, m.company]));
const rows = COMPANIES.map(c => ({ ...c, weekly: Array(weeks).fill(0) }));
for (const d of days) for (const [id, [tokens]] of Object.entries(d.by)) rows.find(r => r.id === owner.get(id)).weekly[week(d.date)] += tokens;
for (const r of rows) r.total = sum(r.weekly);
rows.sort((a, b) => b.total - a.total);
const total = sum(rows.map(r => r.total)), best = days.reduce((a, b) => b.tokens > a.tokens ? b : a);

function top(t, { W }) {
  const phone = W < 500, size = phone ? 72 : 88, font = phone ? 15 : 17;
  const span = `${date(time(days[0].date), { day: "numeric", month: "short", year: "numeric" })} to ${date(last, { day: "numeric", month: "short", year: "numeric" })}`;
  const requests = `${full(sum(models.map(m => m.requests)))} requests, ${full(tools.find(d => d[0] === "shell commands")[1])} shell commands`;
  const price = `$${full(sum(models.map(m => m.usd)))} if i paid API prices`;
  const busy = `busiest day was ${date(time(best.date), { day: "numeric", month: "long" })} with ${short(best.tokens)}`;
  const lines = phone ? [`tokens through ${modelCount} models`, span, requests, price, busy, "gemini tokens are estimated"]
    : [`tokens through ${modelCount} models, ${span}`, `${requests}, ${price}`, `${busy}. gemini tokens are estimated and not priced.`];
  const big = (cls, v, extra = "") => `<text class="${cls}" x="${-size / 22}" y="${n(size * .8)}" font-size="${size}" font-weight="700" letter-spacing="${n(-size * .04)}" fill="${t.fg}"${extra}>${v}</text>`;
  let run = 0;
  const upTo = Array.from({ length: weeks }, (_, i) => run += sum(rows.map(r => r.weekly[i])));
  const frames = Array.from({ length: FRAMES }, (_, i) => big("f", short(upTo[Math.floor(i / FRAMES * weeks)]), ` style="animation-delay:${n(i * PLAY / FRAMES * 100) / 100}s"`)).join("");
  const css = "text{font-variant-numeric:tabular-nums}.f{opacity:0}@media (prefers-reduced-motion:no-preference){" +
    `.f{animation:on ${(PLAY / FRAMES).toFixed(3)}s step-end}.total{animation:off ${PLAY}s step-end}}` +
    "@keyframes on{0%,100%{opacity:1}}@keyframes off{0%{opacity:0}100%{opacity:1}}";
  const y0 = size * .8 + font * 1.9, step = font * 1.5;
  const text = lines.map((s, i) => `<text x="0" y="${n(y0 + i * step)}" font-size="${font}" fill="${i < (phone ? 2 : 1) ? t.fg : t.mute}">${s}</text>`).join("");
  return svg(W, Math.round(y0 + (lines.length - 1) * step + 10), `${short(total)} ${lines.join(". ")}`, css, frames + big("total", short(total)) + text);
}

function graph(t, { W, X0, TALL, STEP, font, small, every }) {
  const wide = (W - X0) / weeks, x = i => X0 + i * wide, base = i => 14 + TALL + i * STEP, end = base(rows.length - 1), H = end + 30;
  // Same scale as the page: square-root heights, so a quiet week still shows next to a huge one.
  const peak = Math.max(...rows.flatMap(r => r.weekly)), high = v => Math.max(1.5, Math.sqrt(v / peak) * TALL);
  const body = rows.map((r, i) => `<path d="M${X0} ${base(i)}H${W}" stroke="${t.rule}" stroke-opacity=".6"/>` +
    `<text x="0" y="${base(i)}" font-size="${font}" font-weight="500" fill="${t.fg}">${r.name} <tspan font-weight="400" fill="${t.mute}">${r.id === "google" ? "about " : ""}${short(r.total)}</tspan></text>`).join("") +
    rows.map((r, i) => `<g fill="${r.color}" stroke="${t.bg}" stroke-width=".8">${r.weekly.map((v, k) => v ? `<path class="b" style="animation-delay:${n(k / weeks * (PLAY - .6) * 100) / 100}s" d="M${n(x(k))} ${base(i)}v${n(-high(v))}h${n(wide - 1)}V${base(i)}z"/>` : "").join("")}</g>`).join("");
  let axis = "", seen = 0;
  for (const d = new Date(time(`${days[0].date.slice(0, 7)}-01`)); d.getTime() < last; d.setUTCMonth(d.getUTCMonth() + 1)) {
    const at = W - ((last - d) / DAY + 1) / (weeks * 7) * (W - X0);
    if (at < X0 || at > W - 62 || seen++ % every) continue;
    axis += `<text x="${n(at)}" y="${end + 23}" font-size="${small}" fill="${t.mute}">${d.getUTCMonth() ? date(d, { month: "short" }).slice(0, 3) : d.getUTCFullYear()}</text>`;
  }
  axis += `<text x="${W}" y="${end + 23}" font-size="${small}" text-anchor="end" fill="${t.mute}">${date(last, { day: "numeric", month: "short" })}</text>` +
    `<text x="${X0}" y="16" font-size="${small}" fill="${t.mute}">each block is a week</text>`;
  const css = "@media (prefers-reduced-motion:no-preference){.b{transform-box:fill-box;transform-origin:50% 100%;animation:grow .6s cubic-bezier(.2,.8,.2,1) both}}@keyframes grow{from{transform:scaleY(0)}}";
  return svg(W, H, `Tokens per week. ${rows.map(r => `${r.name} ${short(r.total)}`).join(", ")}. Heights use a square-root scale.`, css, body + axis);
}

const TEXT = { anthropic: 70, openai: 53, google: 51, mistral: 48, deepseek: 73, cursor: 48 }; // label widths in pixels
const TABS = [
  { file: "all-companies", name: "All companies", width: 122, link: "", on: true },
  ...COMPANIES.map(c => ({ file: c.id, name: c.name, logo: logos[c.id], width: 28 + TEXT[c.id] + 22, link: `#${c.id}` })),
];
const TIMES = [["7 days", "#7d", 68], ["30 days", "#30d", 78], ["90 days", "#90d", 78], ["All time", "", 77]].map(([name, link, width]) => ({ file: name.toLowerCase().replace(" ", "-"), name, link, width, on: !link }));
const tab = (t, { name, logo, width, on }) => svg(width, 44, name, "",
  (logo ? `<g transform="translate(0 11) scale(.84)" fill="${on ? t.fg : t.mute}" fill-rule="evenodd">${logo.map(d => `<path d="${d}"/>`).join("")}</g>` : "") +
  `<text x="${logo ? 28 : 0}" y="26.5" font-size="15.5" fill="${on ? t.fg : t.mute}">${name}</text>${on ? `<path d="M0 39H${width - 22}" stroke="${t.fg}" stroke-width="2"/>` : ""}`);

const at = p => new URL(`../${p}`, import.meta.url);
mkdirSync(at("assets/tabs"), { recursive: true });
for (const [name, t] of Object.entries(THEMES)) {
  for (const [size, s] of Object.entries(SIZES)) {
    writeFileSync(at(`assets/top-${size}-${name}.svg`), top(t, s));
    writeFileSync(at(`assets/weeks-${size}-${name}.svg`), graph(t, s));
  }
  for (const b of [...TABS, ...TIMES]) writeFileSync(at(`assets/tabs/${b.file}-${name}.svg`), tab(t, b));
}

// The part of README.md above the fold-outs is written here; the rest is left alone.
const phone = "(max-width: 600px)", dark = "(prefers-color-scheme: dark)";
const picture = (f, alt) => `<picture><source media="${phone} and ${dark}" srcset="assets/${f}-phone-dark.svg"><source media="${phone}" srcset="assets/${f}-phone-light.svg"><source media="${dark}" srcset="assets/${f}-wide-dark.svg"><img src="assets/${f}-wide-light.svg" alt="${alt}" width="100%"></picture>`;
const strip = tabs => `${tabs.map(b => `<a href="${PAGE}${b.link}"><picture><source media="${dark}" srcset="assets/tabs/${b.file}-dark.svg"><img src="assets/tabs/${b.file}-light.svg" alt="${b.name}" height="44"></picture></a>`).join("")}`;
const readme = readFileSync(at("README.md"), "utf8"), folds = readme.slice(readme.indexOf("<details>"));
writeFileSync(at("README.md"), `i make roblox games, and the apps and bots around them, with claude code and codex.

${picture("top", `${short(total)} AI tokens through ${modelCount} models`)}

<p>${strip(TABS)}<br>${strip(TIMES)}</p>

<a href="${PAGE}">${picture("weeks", "My AI tokens per week, one row per company. Click to explore it.")}</a>

${folds}`);
console.log(`${short(total)} tokens, best day ${best.date} ${short(best.tokens)}`);
