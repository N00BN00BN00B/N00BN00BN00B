// Reads local AI usage from the CodeBurn CLI and writes data/usage.json.
// Only totals are kept (per day, per model, per tool): no project names, prompts, commands or session ids.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (...args) => execFileSync("codeburn", args, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = localDate(new Date());

const models = JSON.parse(run("models", "--period", "all", "--format", "json"))
  .filter(m => m.totalTokens > 0)
  .map(m => ({ id: m.model, tokens: m.totalTokens, usd: Math.round(m.costUSD * 100) / 100, requests: m.calls }))
  .sort((a, b) => b.tokens - a.tokens);

const dir = mkdtempSync(join(tmpdir(), "profile-"));
let days, tools;
try {
  const file = join(dir, "usage.json");
  run("export", "-f", "json", "--from", "2025-01-01", "--to", today, "-o", file);
  const out = JSON.parse(readFileSync(file, "utf8"));
  const perDay = new Map();
  for (const r of out.records) {
    const tokens = r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheWriteTokens;
    if (!tokens) continue;
    const date = localDate(new Date(r.timestamp));
    const day = perDay.get(date) ?? perDay.set(date, {}).get(date);
    const use = day[r.model] ??= [0, 0, 0]; // tokens, requests, USD at API prices
    use[0] += tokens; use[1] += 1; use[2] += r.cost / out.currency.rate;
  }
  days = [...perDay].map(([date, by]) => ({ date, tokens: Object.values(by).reduce((a, b) => a + b[0], 0), by: Object.fromEntries(Object.entries(by).map(([id, u]) => [id, [u[0], u[1], Math.round(u[2] * 100) / 100]])) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const calls = Object.fromEntries(out.tools.map(t => [t.Tool, t.Calls]));
  const count = (...names) => names.reduce((a, name) => a + (calls[name] ?? 0), 0);
  tools = [
    ["shell commands", count("Bash")],
    ["files read", count("Read")],
    ["files written or edited", count("Write", "Edit")],
    ["web searches and pages", count("WebSearch", "WebFetch")],
    ["skills loaded", count("Skill")],
  ];
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (!models.length || !days.length) throw new Error("CodeBurn returned no usage; data/usage.json left as it was");

writeFileSync(new URL("../data/usage.json", import.meta.url), JSON.stringify({ updated: today, models, tools, days }, null, 1) + "\n");
console.log(`${models.length} models, ${days.length} active days, up to ${days.at(-1).date}`);
