#!/usr/bin/env node
/**
 * skill-audit.mjs — behavioural audit of the skill inventory.
 *
 * `context-budget.mjs` answers "what does the listing COST". This answers the
 * question that actually decides whether the inventory is any good:
 *
 *     "Which of these skills is the model ever ACTUALLY reaching for,
 *      and can it tell them apart?"
 *
 * Three findings it produces, in descending order of value:
 *
 *   1. NEVER INVOKED   — a skill nobody and nothing has ever triggered is pure
 *                        listing tax. It costs tokens in every session forever
 *                        and returns nothing.
 *   2. AMBIGUOUS PAIR  — two skills whose descriptions overlap heavily compete
 *                        for the same trigger. The model picks one roughly at
 *                        random, so BOTH become unreliable. This is the failure
 *                        `skillOverrides` was used to patch by hand; this finds
 *                        the next ones automatically.
 *   3. OVER CAP        — a description past 1,536 chars is silently truncated in
 *                        the listing, so its own trigger text may be the part cut.
 *
 * Invocation data comes from this machine's own session transcripts. That makes
 * the "never invoked" signal real but LOCAL — a teammate's usage is not in it.
 * Treat a zero here as "I have never needed this", not "nobody needs this".
 *
 *   node scripts/skill-audit.mjs
 *   node scripts/skill-audit.mjs --days 90     # narrow the invocation window
 *   node scripts/skill-audit.mjs --json
 *   node scripts/skill-audit.mjs --ci          # exit 1 on truncated descriptions
 *                                              # or duplicate skill names
 */

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { homedir } from "node:os";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const CHARS_PER_TOKEN = 3.7;
const asTokens = (chars) => Math.round(chars / CHARS_PER_TOKEN);

const DESC_LISTING_CAP = 1536; // OFFICIAL — truncated past this
const AMBIGUITY_THRESHOLD = 0.5; // Jaccard over content words

const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const ciMode = argv.includes("--ci");
const daysArg = argv.indexOf("--days");
const windowDays = daysArg !== -1 ? Number(argv[daysArg + 1]) : null;
const cutoff = windowDays ? Date.now() - windowDays * 86_400_000 : null;

// ── skill inventory ──────────────────────────────────────────────────────────

function parseFrontmatter(path) {
  let text;
  try {
    text = stripBom(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
  const lines = text.split(/\r?\n/);
  const out = { name: "", description: "", whenToUse: "", bodyLines: lines.length };
  if (lines[0]?.trim() !== "---") return out;
  let key = null;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") break;
    const m = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(lines[i]);
    if (m) {
      key = m[1];
      if (key === "name") out.name = m[2].trim();
      if (key === "description") out.description = m[2].trim();
      if (key === "when_to_use") out.whenToUse = m[2].trim();
      // The skill's own opt-out of the model-facing listing. A zero invocation
      // count on one of these is by design, not a routing failure — reporting
      // them as "never invoked" buries the skills that genuinely should fire.
      if (key === "disable-model-invocation" && /^true$/i.test(m[2].trim())) out.noModelInvoke = true;
    } else if (key && /^\s+\S/.test(lines[i])) {
      if (key === "description") out.description += " " + lines[i].trim();
      if (key === "when_to_use") out.whenToUse += " " + lines[i].trim();
    }
  }
  out.triggerText = `${out.description} ${out.whenToUse}`.trim();
  out.descriptionChars = out.triggerText.length;
  out.listingChars = out.name.length + out.descriptionChars;
  return out;
}

function walk(dir, filename, out = [], depth = 0) {
  if (depth > 8 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, filename, out, depth + 1);
    else if (e.name === filename) out.push(full);
  }
  return out;
}

const readJsonSafe = (p) => {
  try {
    return JSON.parse(stripBom(readFileSync(p, "utf8")));
  } catch {
    return null;
  }
};

const settings = readJsonSafe(join(CLAUDE_HOME, "settings.json")) || {};
const enabledPlugins = new Set(
  Object.entries(settings.enabledPlugins || {})
    .filter(([, v]) => v === true)
    .map(([k]) => k.split("@")[0]),
);
const overrides = settings.skillOverrides || {};
const hiddenStates = new Set(["off", "user-invocable-only"]);

const skills = [];
const nameCollisions = new Map();

for (const p of walk(join(CLAUDE_HOME, "skills"), "SKILL.md")) {
  const s = parseFrontmatter(p);
  if (!s?.name) continue;
  s.source = "user";
  s.path = p;
  s.suppressed = hiddenStates.has(overrides[s.name]) || s.noModelInvoke;
  s.slashOnly = Boolean(s.noModelInvoke);
  skills.push(s);
}

const cacheRoot = join(CLAUDE_HOME, "plugins", "cache");
const seen = new Set();
for (const p of walk(cacheRoot, "SKILL.md")) {
  const parts = p.slice(cacheRoot.length + 1).split(sep);
  const plugin = parts[1];
  if (!plugin || !enabledPlugins.has(plugin)) continue;
  if (!parts.includes("skills") || parts.some((x) => x.startsWith("."))) continue;
  const s = parseFrontmatter(p);
  if (!s?.name) continue;
  const key = `${plugin}::${s.name}`;
  if (seen.has(key)) continue;
  seen.add(key);
  s.source = plugin;
  s.path = p;
  s.suppressed = false; // skillOverrides does not apply to plugin skills
  skills.push(s);
}

for (const s of skills) {
  if (!nameCollisions.has(s.name)) nameCollisions.set(s.name, []);
  nameCollisions.get(s.name).push(s.source);
}

// ── invocation counts from this machine's transcripts ────────────────────────
/**
 * Two invocation shapes exist and both count:
 *   - model-invoked : a tool_use block named "Skill" with input.skill
 *   - user-invoked  : a /slash command, which the CLI records as a command name
 * Anything else that merely MENTIONS a skill name is not an invocation, so this
 * parses structure rather than grepping for names.
 */
const invocations = new Map();
const bump = (name) => name && invocations.set(name, (invocations.get(name) || 0) + 1);

let transcriptsScanned = 0;
let transcriptsSkipped = 0;

function scanTranscript(file) {
  let raw;
  try {
    if (cutoff && statSync(file).mtimeMs < cutoff) {
      transcriptsSkipped++;
      return;
    }
    raw = readFileSync(file, "utf8");
  } catch {
    return;
  }
  transcriptsScanned++;
  for (const line of raw.split("\n")) {
    if (!line || line[0] !== "{") continue;
    // Cheap prefilter — most lines contain neither shape.
    if (!line.includes('"Skill"') && !line.includes("<command-name>")) continue;
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }
    const content = ev?.message?.content;
    if (Array.isArray(content)) {
      for (const block of content) {
        if (block?.type === "tool_use" && block?.name === "Skill") bump(block?.input?.skill);
        if (block?.type === "text" && typeof block.text === "string") {
          const m = /<command-name>\/?([a-z0-9:-]+)<\/command-name>/i.exec(block.text);
          if (m) bump(m[1]);
        }
      }
    } else if (typeof content === "string") {
      const m = /<command-name>\/?([a-z0-9:-]+)<\/command-name>/i.exec(content);
      if (m) bump(m[1]);
    }
  }
}

/** walk() matches one exact filename; transcripts are *.jsonl, so collect by suffix. */
function collectJsonl(dir, out = [], depth = 0) {
  if (depth > 6 || !existsSync(dir)) return out;
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) collectJsonl(full, out, depth + 1);
    else if (e.name.endsWith(".jsonl")) out.push(full);
  }
  return out;
}
for (const f of collectJsonl(join(CLAUDE_HOME, "projects"))) scanTranscript(f);

// ── ambiguity: which skills compete for the same trigger ─────────────────────
/**
 * Jaccard similarity over content words. Two descriptions above the threshold
 * are routing rivals — the model has no reliable way to prefer one, so it will
 * sometimes pick the wrong one and sometimes pick neither.
 */
const STOP = new Set(
  ("a an the and or of to for in on with when use using this that it is are be by from as at into " +
    "your you claude skill should if any all not no can will more than then use-when about via per")
    .split(" "),
);
const tokenize = (s) =>
  new Set(
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );

const visible = skills.filter((s) => !s.suppressed);
for (const s of visible) s.words = tokenize(s.triggerText);

const ambiguous = [];
for (let i = 0; i < visible.length; i++) {
  for (let j = i + 1; j < visible.length; j++) {
    const a = visible[i];
    const b = visible[j];
    if (!a.words.size || !b.words.size) continue;
    let inter = 0;
    for (const w of a.words) if (b.words.has(w)) inter++;
    const union = a.words.size + b.words.size - inter;
    const score = inter / union;
    if (score >= AMBIGUITY_THRESHOLD) {
      ambiguous.push({
        a: a.name,
        aSource: a.source,
        b: b.name,
        bSource: b.source,
        score: Number(score.toFixed(2)),
      });
    }
  }
}
ambiguous.sort((x, y) => y.score - x.score);

// ── findings ─────────────────────────────────────────────────────────────────

const overCap = visible
  .filter((s) => s.descriptionChars > DESC_LISTING_CAP)
  .sort((a, b) => b.descriptionChars - a.descriptionChars);

const duplicateNames = [...nameCollisions.entries()].filter(([, sources]) => sources.length > 1);

const withUse = visible
  .map((s) => ({
    name: s.name,
    source: s.source,
    tokens: asTokens(s.listingChars),
    invocations: invocations.get(s.name) || 0,
  }))
  .sort((a, b) => a.invocations - b.invocations || b.tokens - a.tokens);

const neverInvoked = withUse.filter((s) => s.invocations === 0);
const deadWeightTokens = neverInvoked.reduce((a, s) => a + s.tokens, 0);
const totalTokens = withUse.reduce((a, s) => a + s.tokens, 0);

const hardFailures = [];
if (overCap.length) hardFailures.push(`${overCap.length} description(s) over the ${DESC_LISTING_CAP}-char cap — silently truncated`);
if (duplicateNames.length) hardFailures.push(`${duplicateNames.length} duplicate skill name(s) — resolution is undefined`);

// ── report ───────────────────────────────────────────────────────────────────

if (asJson) {
  console.log(
    JSON.stringify(
      {
        claudeHome: CLAUDE_HOME,
        transcriptsScanned,
        transcriptsSkipped,
        windowDays,
        totals: { skills: visible.length, suppressed: skills.length - visible.length, listingTokens: totalTokens },
        neverInvoked,
        deadWeightTokens,
        ambiguous,
        overCap: overCap.map((s) => ({ name: s.name, source: s.source, chars: s.descriptionChars })),
        duplicateNames,
        hardFailures,
      },
      null,
      2,
    ),
  );
} else {
  const slashOnly = skills.filter((s) => s.slashOnly).length;
  console.log(`\nSkill behavioural audit — ${CLAUDE_HOME}`);
  console.log(
    `${visible.length} model-invocable, ${slashOnly} slash-only, ` +
      `${skills.length - visible.length - slashOnly} suppressed. ` +
      `${totalTokens} tok listing. ${transcriptsScanned} transcript(s) scanned` +
      (windowDays ? ` (last ${windowDays} days, ${transcriptsSkipped} older skipped)` : "") +
      `.`,
  );
  if (slashOnly) {
    console.log(
      `Slash-only skills are excluded below: they carry disable-model-invocation:true,\n` +
        `so a zero invocation count is by design and would only bury the real signal.`,
    );
  }
  console.log("=".repeat(100));

  console.log(`\n1. NEVER INVOKED on this machine — ${neverInvoked.length} skill(s), ${deadWeightTokens} tok`);
  console.log(`   Local signal only: a teammate's usage is not in this data. Zero means "I have never`);
  console.log(`   needed this", not "nobody needs it". Suppress or delete only after checking with the team.`);
  console.log("-".repeat(100));
  if (!neverInvoked.length) {
    console.log("   None — every visible skill has been triggered at least once.");
  } else {
    for (const s of neverInvoked.slice(0, 25)) {
      console.log(`   ${String(s.tokens).padStart(4)} tok  ${s.name.padEnd(42)} ${s.source}`);
    }
    if (neverInvoked.length > 25) console.log(`   … and ${neverInvoked.length - 25} more (use --json for all)`);
  }

  console.log(`\n2. AMBIGUOUS PAIRS — ${ambiguous.length} pair(s) above ${AMBIGUITY_THRESHOLD} description overlap`);
  console.log(`   Both skills in a pair are unreliable, not just one: the model has no basis to prefer`);
  console.log(`   either. Fix by narrowing one description, or suppress the redundant one.`);
  console.log("-".repeat(100));
  if (!ambiguous.length) {
    console.log("   None — every visible skill has a distinguishable trigger surface.");
  } else {
    for (const p of ambiguous.slice(0, 20)) {
      console.log(`   ${p.score.toFixed(2)}  ${p.a} (${p.aSource})`);
      console.log(`         vs ${p.b} (${p.bSource})`);
    }
    if (ambiguous.length > 20) console.log(`   … and ${ambiguous.length - 20} more`);
  }

  console.log(`\n3. TRUNCATED DESCRIPTIONS — ${overCap.length} over ${DESC_LISTING_CAP} chars`);
  console.log("-".repeat(100));
  if (!overCap.length) console.log("   None.");
  for (const s of overCap) console.log(`   ${String(s.descriptionChars).padStart(5)} chars  ${s.name.padEnd(42)} ${s.source}`);

  if (duplicateNames.length) {
    console.log(`\n4. DUPLICATE NAMES — resolution is undefined`);
    console.log("-".repeat(100));
    for (const [name, sources] of duplicateNames) console.log(`   ${name.padEnd(42)} ${sources.join(", ")}`);
  }

  console.log(
    hardFailures.length
      ? `\nHARD FAILURES\n${"-".repeat(100)}\n` + hardFailures.map((f) => `  ${f}`).join("\n") + "\n"
      : `\nNo hard failures. Findings 1 and 2 are judgement calls, not errors.\n`,
  );
}

if (ciMode && hardFailures.length) process.exit(1);
