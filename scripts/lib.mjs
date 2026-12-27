// Shared by the README graphs and the interactive page: who makes which model, names, colours, loading.
import { readFileSync } from "node:fs";
const json = p => JSON.parse(readFileSync(new URL(`../data/${p}`, import.meta.url), "utf8"));
export const logos = json("logos.json");
export const COMPANIES = [
  { id: "anthropic", name: "Anthropic", test: /^claude/, color: "#e0714a" },
  { id: "openai", name: "OpenAI", test: /^gpt/, color: "#2fa58c" },
  { id: "google", name: "Google", test: /^gemini/, color: "#4a86e8" },
  { id: "mistral", name: "Mistral", test: /devstral|mistral/, color: "#e8a317" },
  { id: "deepseek", name: "DeepSeek", test: /deepseek/, color: "#5b74f0" },
  { id: "cursor", name: "Cursor", test: /^cursor/, color: "#8b949e" },
];
const COLORS = {
  "claude-opus-5-6": "#f7b23b", "claude-opus-5-5": "#f2703a", "claude-opus-5": "#cf4433", "claude-opus-4-8": "#a03545",
  "claude-fable-5-2": "#c2508c", "claude-fable-5-1": "#a83c74", "claude-fable-5": "#87336a",
  "claude-sonnet-5-6": "#9d7cc4", "claude-sonnet-5-5": "#8562ad", "claude-sonnet-5": "#6f4f96", "claude-sonnet-4-6": "#5c4480",
  "claude-haiku-5-5": "#5f7fb8", "claude-haiku-4-5-20251001": "#4c669a",
  "gemini-app": "#4a86e8", "gemini-ai-mode": "#3fa9c9", "gemini-3.5-flash-medium": "#7a8fe0",
  "gpt-6.1-sol": "#8fe0c0", "gpt-5.5": "#1f8a86", "gpt-5.4": "#2b7fa0", "gpt-5.2": "#5a7f9c", "gpt-5.6-luna": "#6fc0d6",
  "gpt-5.6-sol": "#2fa58c", "gpt-6-sol": "#57c4a3", "gpt-6-astra": "#8bcf6b", "gpt-reserve": "#7f8b99", "gpt-5.6-terra": "#4c8f5a", "gpt-6-luna": "#4aa8c4",
};
const NAMES = {
  "gpt-reserve": "GPT reserve", "gemini-3.5-flash-medium": "Gemini 3.5 Flash", "ollama/devstral-small-2:latest": "Devstral Small 2",
  "opencode/deepseek-v4.1-flash-free": "DeepSeek V4.1 Flash", "cursor-agent-auto": "Auto", "gemini-app": "Gemini app", "gemini-ai-mode": "Search AI Mode",
};
const cap = s => s[0].toUpperCase() + s.slice(1);
export function nameOf(id) {
  if (NAMES[id]) return NAMES[id];
  let m = id.match(/^claude-(\w+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/);
  if (m) return `${cap(m[1])} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
  m = id.match(/^gpt-([\d.]+)(?:-(\w+))?$/);
  return m ? `GPT-${m[1]}${m[2] ? ` ${cap(m[2])}` : ""}` : id;
}
export function load() {
  const { updated, tools, days } = json("usage.json");
  // Gemini comes from Google's own export (scripts/gemini.py); its tokens are estimates and have no price.
  const gemini = json("gemini.json"), byDate = new Map(days.map(d => [d.date, d]));
  for (const [id, use] of Object.entries(gemini.days)) for (const [date, [tokens, prompts]] of Object.entries(use)) {
    if (date > updated) continue;
    if (!byDate.has(date)) { const d = { date, tokens: 0, by: {} }; byDate.set(date, d); days.push(d); }
    byDate.get(date).by[id] = [tokens, prompts, 0];
    byDate.get(date).tokens += tokens;
  }
  days.sort((a, b) => a.date < b.date ? -1 : 1);
  const totals = {};
  for (const d of days) for (const [id, u] of Object.entries(d.by)) u.forEach((v, i) => { (totals[id] ??= [0, 0, 0])[i] += v; });
  const models = Object.entries(totals).map(([id, [tokens, requests, usd]]) => {
    const company = COMPANIES.find(c => c.test.test(id));
    if (!company) throw new Error(`No company for ${id}; add it to COMPANIES in scripts/lib.mjs`);
    return { id, name: nameOf(id), company: company.id, color: COLORS[id] ?? company.color, counts: !/reserve|auto$/.test(id) && !(id in gemini.days), estimated: id in gemini.days, tokens, requests, usd };
  }).sort((a, b) => b.tokens - a.tokens || b.requests - a.requests);
  // Two ids are routes that pick a model for you, so they aren't counted as models.
  const modelCount = models.filter(m => m.counts).length;
  return { updated, geminiUpdated: gemini.updated, tools, days, models, modelCount };
}
