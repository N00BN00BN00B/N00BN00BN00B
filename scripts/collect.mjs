// Reads local AI usage from the CodeBurn CLI and writes data/usage.json.
// Only totals are kept (per day, per model, per tool): no project names, prompts, commands or session ids.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const localDate = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = localDate(new Date());

const dir = mkdtempSync(join(tmpdir(), "profile-"));
const run = promisify(execFile);
async function exported(name, provider, env = {}) {
  const file = join(dir, `${name}.json`);
  await run("codeburn", ["export", "-f", "json", "--provider", provider, "--from", "2025-01-01", "--to", today, "-o", file], { env: { ...process.env, ...env }, maxBuffer: 1 << 28 });
  return JSON.parse(readFileSync(file, "utf8"));
}
let days, tools;
try {
  // Codex is counted from slim copies of all its sessions, because CodeBurn can't read the compressed ones.
  const codexHome = join(dir, "codex");
  await run("python3", [fileURLToPath(new URL("codex.py", import.meta.url)), codexHome]);
  const codex = await exported("codex", "codex", { CODEX_HOME: codexHome, CODEBURN_CACHE_DIR: join(dir, "cache") });
  const all = await exported("all", "all"), plainCodex = await exported("plain-codex", "codex");
  const records = [...all.records.filter(r => r.provider !== "codex").map(r => [r, all.currency.rate]), ...codex.records.map(r => [r, codex.currency.rate])];
  const perDay = new Map();
  for (const [r, rate] of records) {
    const tokens = r.inputTokens + r.outputTokens + r.cacheReadTokens + r.cacheWriteTokens;
    if (!tokens) continue;
    const date = localDate(new Date(r.timestamp));
    const day = perDay.get(date) ?? perDay.set(date, {}).get(date);
    const use = day[r.model] ??= [0, 0, 0]; // tokens, requests, USD at API prices
    use[0] += tokens; use[1] += 1; use[2] += r.cost / rate;
  }
  days = [...perDay].map(([date, by]) => ({ date, tokens: Object.values(by).reduce((a, b) => a + b[0], 0), by: Object.fromEntries(Object.entries(by).map(([id, u]) => [id, [u[0], u[1], Math.round(u[2] * 100) / 100]])) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const calls = (from, name) => from.tools.find(t => t.Tool === name)?.Calls ?? 0;
  const count = (...names) => names.reduce((a, name) => a + calls(all, name) - calls(plainCodex, name) + calls(codex, name), 0);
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
if (!days.length) throw new Error("CodeBurn returned no usage; data/usage.json left as it was");

writeFileSync(new URL("../data/usage.json", import.meta.url), JSON.stringify({ updated: today, tools, days }, null, 1) + "\n");
console.log(`${days.length} active days, up to ${days.at(-1).date}`);
