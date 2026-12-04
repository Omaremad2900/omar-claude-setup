#!/usr/bin/env node
/**
 * context-budget.mjs — measure the fixed context cost of this Claude Code setup.
 *
 * Every budget below is an Anthropic published limit unless marked LOCAL:
 *
 *   CLAUDE.md            < 200 lines            (docs/en/memory, costs, features-overview)
 *   Skill listing        1% of context window   (docs/en/skills — overflow SILENTLY drops
 *                                                descriptions, least-used first)
 *   Skill description    1,536 chars in listing (description + when_to_use, Claude Code)
 *                        1,024 chars            (Agent Skills spec, portable ceiling)
 *   Subagent descriptions warning > 15,000 tok  (docs/en/sub-agents)
 *
 * The three mechanics that decide what to optimize:
 *
 *  - MEMORY FILES are usually the biggest and least visible cost. A rule in
 *    `rules/` WITHOUT `paths:` frontmatter loads at launch with the same priority
 *    as CLAUDE.md, AND reloads inside every non-fork subagent. With `paths:` it
 *    loads only when a matching file is touched. Measured here 2026-09-05:
 *    48.9k tokens before path-gating, ~4.4k after.
 *  - The SKILL LISTING is NOT re-paid in subagents — a non-fork subagent starts
 *    fresh and gets only the skills named in its `skills:` field. Skill count is a
 *    ROUTING-QUALITY problem, not a fan-out problem.
 *  - CLAUDE.md IS re-paid per subagent, which is why the 200-line rule matters.
 *
 * Usage:
 *   node scripts/context-budget.mjs            # human report
 *   node scripts/context-budget.mjs --json     # machine output for CI
 *   node scripts/context-budget.mjs --ci       # exit 1 if any budget is exceeded
 *
 * Token counts are ESTIMATES (chars/3.7) for tracking change and enforcing
 * ceilings. `/context` is the ground truth; `/doctor` gives Anthropic's own
 * estimate of skill-listing cost.
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { homedir } from "node:os";

/**
 * Windows tooling (PowerShell Set-Content -Encoding utf8, some editors) writes a
 * UTF-8 BOM. JSON.parse rejects it outright, and markdown frontmatter is only
 * recognised when `---` is the very first character - so a BOM silently disables
 * both. Strip it on every read rather than trusting the writer.
 */
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const CONTEXT_WINDOW = Number(process.env.CONTEXT_WINDOW_TOKENS || 1_000_000);
const CHARS_PER_TOKEN = 3.7;
const asTokens = (chars) => Math.round(chars / CHARS_PER_TOKEN);

const BUDGETS = {
  claudeMdLines: 200, // OFFICIAL
  alwaysLoadedTokens: 8000, // LOCAL: CLAUDE.md + every ungated rule
  skillListingTokens: Math.round(CONTEXT_WINDOW * 0.01), // OFFICIAL: 1% of context
  subagentDescriptionTokens: 15000, // OFFICIAL
  stdioServers: 6, // LOCAL: one OS process each
};
const SKILL_DESC_LISTING_CAP = 1536; // OFFICIAL
const SKILL_DESC_PORTABLE_CAP = 1024; // OFFICIAL (Agent Skills spec)

const args = new Set(process.argv.slice(2));
const asJson = args.has("--json");
const ciMode = args.has("--ci");

const readJsonSafe = (p) => {
  try {
    return JSON.parse(stripBom(readFileSync(p, "utf8")));
  } catch {
    return null;
  }
};

/** Parse the frontmatter fields that actually cost context. */
function parseFrontmatter(path) {
  let text;
  try {
    text = stripBom(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  const lines = text.split(/\r?\n/);
  const out = {
    name: "",
    description: "",
    whenToUse: "",
    hasPaths: false,
    noModelInvoke: false,
    chars: text.length,
    descriptionChars: 0,
    listingChars: 0,
  };
  if (lines[0]?.trim() !== "---") return out;
  let key = null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") break;
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (m) {
      key = m[1];
      if (key === "paths") out.hasPaths = true;
      if (key === "name") out.name = m[2].trim();
      if (key === "description") out.description = m[2].trim();
      if (key === "when_to_use") out.whenToUse = m[2].trim();
      // Removes the skill from the model-facing listing; /name invocation still works.
      if (key === "disable-model-invocation" && /^true$/i.test(m[2].trim())) out.noModelInvoke = true;
    } else if (key && /^\s+\S/.test(lines[i])) {
      if (key === "description") out.description += " " + lines[i].trim();
      if (key === "when_to_use") out.whenToUse += " " + lines[i].trim();
    }
  }
  out.descriptionChars = out.description.length + out.whenToUse.length;
  out.listingChars = out.name.length + out.descriptionChars;
  return out;
}

// `match` is a filename or a predicate. Hidden entries (.trash, .bucket-*, ...) are never listed by Claude Code.
function walk(dir, match, out = [], depth = 0) {
  if (depth > 8 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  const hit = typeof match === "function" ? match : (n) => n === match;
  for (const e of entries) {
    if (e.name.startsWith(".")) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, match, out, depth + 1);
    else if (hit(e.name)) out.push(full);
  }
  return out;
}

// --- memory files (the big one) ---------------------------------------------

const claudeMdPath = join(CLAUDE_HOME, "CLAUDE.md");
let claudeMdLines = 0;
let claudeMdChars = 0;
if (existsSync(claudeMdPath)) {
  const t = stripBom(readFileSync(claudeMdPath, "utf8"));
  claudeMdChars = t.length;
  claudeMdLines = t.split(/\r?\n/).length;
}

const rulesDir = join(CLAUDE_HOME, "rules");
const gated = [];
const ungated = [];
if (existsSync(rulesDir)) {
  for (const f of readdirSync(rulesDir)) {
    if (!f.endsWith(".md")) continue;
    const fm = parseFrontmatter(join(rulesDir, f));
    if (!fm) continue;
    (fm.hasPaths ? gated : ungated).push({ file: f, chars: fm.chars });
  }
}
const ungatedChars = ungated.reduce((a, r) => a + r.chars, 0);
const gatedChars = gated.reduce((a, r) => a + r.chars, 0);
const alwaysLoadedChars = claudeMdChars + ungatedChars;

// --- skills ------------------------------------------------------------------

const settings = readJsonSafe(join(CLAUDE_HOME, "settings.json")) || {};
const enabledPlugins = new Set(
  Object.entries(settings.enabledPlugins || {})
    .filter(([, v]) => v === true)
    .map(([k]) => k.split("@")[0]),
);

// skillOverrides removes a skill from the listing without touching its files.
// "off" and "user-invocable-only" hide it from the model entirely; "name-only"
// keeps the name but drops the description. Plugin skills are NOT affected by
// skillOverrides — those are all-or-nothing per plugin via enabledPlugins.
const overrides = settings.skillOverrides || {};
const hiddenStates = new Set(["off", "user-invocable-only"]);
let suppressedCount = 0;

const groups = new Map();
let slashOnlyCount = 0;
const addSkill = (g, s) => {
  // `disable-model-invocation: true` is the skill's OWN opt-out of the listing.
  // It is not the same lever as skillOverrides — it lives in the skill file, the
  // author controls it, and /name invocation still works. Counting these as
  // listing cost overstates the budget, which this script did until 2026-09-05.
  if (s.noModelInvoke) {
    slashOnlyCount++;
    return;
  }
  const state = overrides[s.name];
  if (state && hiddenStates.has(state)) {
    suppressedCount++;
    return; // costs nothing in the listing
  }
  if (state === "name-only") s.listingChars = s.name.length;
  if (!groups.has(g)) groups.set(g, []);
  groups.get(g).push(s);
};

// A skill and a command share one namespace, and the same skill is often synced into several folders
// (skills/synced/<bucket>/...): count each name once, as the listing does.
const userNames = new Set();
const addUser = (g, s, fallbackName) => {
  if (!s.name) {
    s.name = fallbackName;
    s.listingChars += fallbackName.length;
  }
  if (userNames.has(s.name)) return;
  userNames.add(s.name);
  addSkill(g, s);
};

for (const p of walk(join(CLAUDE_HOME, "skills"), "SKILL.md")) {
  const s = parseFrontmatter(p);
  if (s) addUser("(user skills)", s, basename(dirname(p)));
}

// Commands are listed like skills (commands/<ns>/<name>.md -> <ns>:<name>).
const commandsDir = join(CLAUDE_HOME, "commands");
for (const p of walk(commandsDir, (n) => n.endsWith(".md"))) {
  const s = parseFrontmatter(p);
  if (!s) continue;
  if (!s.description) {
    // No description in the frontmatter: Claude Code lists the command's first body line instead.
    const body = stripBom(readFileSync(p, "utf8")).split(/\r?\n/);
    let i = 0;
    if (body[0]?.trim() === "---") i = body.findIndex((l, n) => n > 0 && l.trim() === "---") + 1;
    const first = body.slice(i).find((l) => l.trim()) ?? "";
    s.description = first.replace(/^#+\s*/, "").trim().slice(0, 200);
    s.descriptionChars = s.description.length + s.whenToUse.length;
  }
  s.listingChars = s.name.length + s.descriptionChars;
  addUser("(commands)", s, relative(commandsDir, p).replace(/\.md$/, "").split(sep).join(":"));
}

// Dedupe: the plugin cache keeps multiple version dirs, and some plugins vendor
// copies of other plugins' skills. Count each (plugin, skill) once.
const cacheRoot = join(CLAUDE_HOME, "plugins", "cache");
const seen = new Set();
for (const p of walk(cacheRoot, "SKILL.md")) {
  const parts = p.slice(cacheRoot.length + 1).split(sep);
  const plugin = parts[1];
  if (!plugin || !enabledPlugins.has(plugin)) continue;
  if (!parts.includes("skills") || parts.some((x) => x.startsWith("."))) continue;
  const s = parseFrontmatter(p);
  if (!s) continue;
  const key = `${plugin}::${s.name || p}`;
  if (seen.has(key)) continue;
  seen.add(key);
  addSkill(plugin, s);
}
const allSkills = [...groups.values()].flat();
const skillListingChars = allSkills.reduce((a, s) => a + s.listingChars, 0);

// --- subagents + mcp ---------------------------------------------------------

const agentsDir = join(CLAUDE_HOME, "agents");
let agentDescChars = 0;
let agentCount = 0;
if (existsSync(agentsDir)) {
  for (const f of readdirSync(agentsDir)) {
    if (!f.endsWith(".md")) continue;
    const a = parseFrontmatter(join(agentsDir, f));
    if (a) {
      agentDescChars += a.descriptionChars;
      agentCount++;
    }
  }
}

const mcp = readJsonSafe(join(CLAUDE_HOME, ".mcp.json")) || {};
const servers = Object.entries(mcp.mcpServers || {}).filter(([k]) => !k.startsWith("//"));
const stdio = servers.filter(([, v]) => v.type !== "http" && v.type !== "sse");
const remote = servers.filter(([, v]) => v.type === "http" || v.type === "sse");

// --- evaluate ----------------------------------------------------------------

const measured = {
  claudeMdLines,
  alwaysLoadedTokens: asTokens(alwaysLoadedChars),
  skillListingTokens: asTokens(skillListingChars),
  subagentDescriptionTokens: asTokens(agentDescChars),
  stdioServers: stdio.length,
};

const violations = [];
for (const k of Object.keys(measured)) {
  if (BUDGETS[k] !== undefined && measured[k] > BUDGETS[k]) {
    violations.push({ budget: k, limit: BUDGETS[k], actual: measured[k] });
  }
}

const overListing = allSkills
  .filter((s) => s.descriptionChars > SKILL_DESC_LISTING_CAP)
  .sort((a, b) => b.descriptionChars - a.descriptionChars);
const overPortable = allSkills.filter((s) => s.descriptionChars > SKILL_DESC_PORTABLE_CAP);

const byGroup = [...groups.entries()]
  .map(([group, list]) => ({
    group,
    skills: list.length,
    tokens: asTokens(list.reduce((a, s) => a + s.listingChars, 0)),
  }))
  .sort((a, b) => b.tokens - a.tokens);

// --- report ------------------------------------------------------------------

if (asJson) {
  console.log(
    JSON.stringify(
      {
        claudeHome: CLAUDE_HOME,
        contextWindow: CONTEXT_WINDOW,
        measured,
        budgets: BUDGETS,
        violations,
        memory: {
          claudeMdTokens: asTokens(claudeMdChars),
          ungatedRules: ungated.map((r) => r.file),
          ungatedTokens: asTokens(ungatedChars),
          gatedRules: gated.length,
          gatedTokensIfAllLoaded: asTokens(gatedChars),
        },
        skills: { count: allSkills.length, byGroup },
      },
      null,
      2,
    ),
  );
} else {
  const row = (label, actual, limit, unit, note = "") => {
    const over = limit !== undefined && actual > limit;
    const pct = limit ? Math.min(100, Math.round((actual / limit) * 100)) : 0;
    const bar = limit ? `[${"#".repeat(Math.round(pct / 5))}${".".repeat(20 - Math.round(pct / 5))}] ${String(pct).padStart(3)}%` : "";
    return `${label.padEnd(24)}${String(actual).padStart(7)} ${unit.padEnd(5)} ${bar}${limit !== undefined ? `  limit ${limit}` : ""}${over ? "  <-- OVER" : ""}${note ? `  ${note}` : ""}`;
  };

  console.log(`\nContext budget — ${CLAUDE_HOME}`);
  console.log(`Context window assumed: ${CONTEXT_WINDOW.toLocaleString()} tok. Ground truth: /context and /doctor.`);
  console.log("=".repeat(100));
  console.log(row("CLAUDE.md", claudeMdLines, BUDGETS.claudeMdLines, "lines", "re-paid in EVERY subagent"));
  console.log(row("Always-loaded memory", measured.alwaysLoadedTokens, BUDGETS.alwaysLoadedTokens, "tok", "CLAUDE.md + ungated rules"));
  console.log(row("Skill listing", measured.skillListingTokens, BUDGETS.skillListingTokens, "tok", "1% of context; NOT re-paid in subagents"));
  console.log(row("Subagent descriptions", measured.subagentDescriptionTokens, BUDGETS.subagentDescriptionTokens, "tok", `${agentCount} agents`));
  console.log(row("MCP stdio servers", measured.stdioServers, BUDGETS.stdioServers, "proc", `+${remote.length} remote (no local process)`));

  console.log(`\nMemory files — the cost that hides\n${"-".repeat(100)}`);
  console.log(`  CLAUDE.md                     ${String(asTokens(claudeMdChars)).padStart(6)} tok`);
  console.log(`  Rules WITHOUT paths: (${String(ungated.length).padStart(2)})     ${String(asTokens(ungatedChars)).padStart(6)} tok   <-- loads every session AND every subagent`);
  for (const r of ungated.sort((a, b) => b.chars - a.chars)) {
    console.log(`      ${String(asTokens(r.chars)).padStart(5)} tok  ${r.file}`);
  }
  console.log(`  Rules WITH paths:    (${String(gated.length).padStart(2)})     ${String(asTokens(gatedChars)).padStart(6)} tok   deferred — only when a matching file is touched`);

  if (measured.skillListingTokens > BUDGETS.skillListingTokens) {
    console.log(
      `\n!! Skill listing exceeds its budget. Claude Code does NOT error — it silently shortens\n` +
        `   descriptions, dropping them starting with the skills you invoke LEAST. The symptom is\n` +
        `   a skill that quietly stops triggering. /context shows the POST-truncation number.`,
    );
  }

  console.log(
    `\nSkills: ${allSkills.length} in the listing` +
      ` · ${slashOnlyCount} slash-only (disable-model-invocation)` +
      ` · ${suppressedCount} suppressed (skillOverrides)`,
  );
  console.log(`Only the first group costs listing tokens. The other two cost nothing.`);

  console.log(`\nTop skill-listing consumers\n${"-".repeat(100)}`);
  for (const g of byGroup.slice(0, 10)) {
    console.log(`  ${String(g.tokens).padStart(6)} tok  ${String(g.skills).padStart(3)} skills  ${g.group}`);
  }
  if (overListing.length) {
    console.log(`\n${overListing.length} description(s) over the ${SKILL_DESC_LISTING_CAP}-char listing cap (truncated in place).`);
  }
  if (overPortable.length) {
    console.log(`${overPortable.length} over the ${SKILL_DESC_PORTABLE_CAP}-char spec cap — NOT portable to claude.ai / the Skills API.`);
  }

  if (violations.length) {
    console.log(`\nBUDGET EXCEEDED\n${"-".repeat(100)}`);
    for (const v of violations) console.log(`  ${v.budget}: ${v.actual} > ${v.limit}`);
    console.log(
      `\nRemedies, highest leverage first:\n` +
        `  1. Give every rule 'paths:' frontmatter. Without it a rule loads in every session\n` +
        `     AND every subagent. This is usually the single biggest win.\n` +
        `  2. 'disable-model-invocation: true' removes a skill from the listing entirely\n` +
        `     while keeping /name invocation.\n` +
        `  3. Move project-specific skills to that project's .claude/skills/ (nested dirs load lazily).\n` +
        `  4. Trim skill descriptions — keep trigger keywords, cut prose.\n` +
        `  5. Split into role profiles so nobody loads everything.\n`,
    );
  } else {
    console.log(`\nAll budgets within limits.\n`);
  }
}

if (ciMode && violations.length) process.exit(1);
