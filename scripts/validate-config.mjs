#!/usr/bin/env node
/**
 * validate-config.mjs — structural validation of the platform's own content.
 *
 * Everything checked here has already broken silently at least once in this
 * repo. None of it produced an error at runtime:
 *
 *   - 11 rules carried a `paths:` list with the `paths:` key missing, so the
 *     globs folded into `description` and the gating never applied.
 *   - 13 rules had no frontmatter at all and loaded in every session.
 *   - 48 files carried a UTF-8 BOM, which pushes `---` off line 1 and disables
 *     frontmatter parsing entirely.
 *   - 15 agents referenced superseded model IDs for months.
 *
 * That is the pattern worth defending against: configuration that fails by
 * quietly doing nothing.
 *
 *   node scripts/validate-config.mjs
 *   node scripts/validate-config.mjs --ci    # exit 1 on any error
 */

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ciMode = process.argv.includes("--ci");

/**
 * Agent `model:` values. Aliases are preferred — they track the newest model in
 * each tier, so a release never strands an agent on a superseded ID. Full IDs
 * mirror the current tier in the claude-api skill (the authority).
 */
const VALID_MODELS = new Set([
  "opus", "sonnet", "haiku", "inherit",
  "claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-1",
]);

/** Rules deliberately loaded in every session. Everything else needs `paths:`. */
const ALWAYS_LOADED = new Set(["git-safety.md", "context-management.md", "judge-threshold.md"]);

/** The only frontmatter fields portable to claude.ai / the Skills API. */
const SPEC_SKILL_FIELDS = new Set(["name", "description", "license", "compatibility", "metadata", "allowed-tools"]);

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push({ file, msg });
const warn = (file, msg) => warnings.push({ file, msg });

function readText(p) {
  const raw = readFileSync(p, "utf8");
  return { raw, text: raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw, hadBom: raw.charCodeAt(0) === 0xfeff };
}

/** Minimal frontmatter reader: keys and whether the block is well-formed. */
function frontmatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") return { present: false, keys: [], orphanList: false, raw: "" };
  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) return { present: true, unterminated: true, keys: [], orphanList: false, raw: "" };
  const body = lines.slice(1, end);
  const keys = [];
  let orphanList = false;
  let sawKey = false;
  for (const l of body) {
    const m = /^([A-Za-z0-9_-]+):/.exec(l);
    if (m) {
      keys.push(m[1]);
      sawKey = true;
    } else if (/^\s+-\s/.test(l) && !sawKey) {
      orphanList = true; // a list item before any key
    }
  }
  return { present: true, keys, orphanList, raw: body.join("\n"), values: body };
}

function eachMarkdown(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (f.isDirectory()) out.push(...eachMarkdown(join(dir, f.name)));
    else if (f.name.endsWith(".md")) out.push(join(dir, f.name));
  }
  return out;
}

// ── rules ────────────────────────────────────────────────────────────────────
for (const p of eachMarkdown(join(ROOT, "rules"))) {
  const name = basename(p);
  const { text, hadBom } = readText(p);
  if (hadBom) err(`rules/${name}`, "UTF-8 BOM — pushes `---` off line 1, so frontmatter is not parsed at all");

  const fm = frontmatter(text);
  if (fm.unterminated) {
    err(`rules/${name}`, "frontmatter opened with `---` but never closed");
    continue;
  }
  if (ALWAYS_LOADED.has(name)) {
    if (fm.present && fm.keys.includes("paths")) {
      warn(`rules/${name}`, "listed as always-loaded but has `paths:` — it will now be gated");
    }
    continue;
  }
  if (!fm.present) {
    err(`rules/${name}`, "no frontmatter — loads in EVERY session and every subagent. Add `paths:`");
  } else if (!fm.keys.includes("paths")) {
    err(
      `rules/${name}`,
      fm.orphanList
        ? "glob list present but the `paths:` key is missing — the globs fold into `description` and gate nothing"
        : "no `paths:` — loads in every session and every subagent",
    );
  }
}

// ── agents ───────────────────────────────────────────────────────────────────
for (const p of eachMarkdown(join(ROOT, "agents"))) {
  const name = basename(p);
  const { text, hadBom } = readText(p);
  if (hadBom) err(`agents/${name}`, "UTF-8 BOM — frontmatter (including `model:`) is not parsed");

  const fm = frontmatter(text);
  if (!fm.present) {
    err(`agents/${name}`, "no frontmatter — agent will not load");
    continue;
  }
  if (!fm.keys.includes("name")) err(`agents/${name}`, "missing `name:`");
  if (!fm.keys.includes("description")) err(`agents/${name}`, "missing `description:` — it cannot be routed to");

  const modelLine = (fm.values || []).find((l) => /^model:/.test(l));
  if (modelLine) {
    const model = modelLine.replace(/^model:\s*/, "").trim();
    if (!VALID_MODELS.has(model)) {
      err(`agents/${name}`, `model "${model}" is not in the current tier — resolve via the claude-api skill`);
    }
  }
}

// ── skills ───────────────────────────────────────────────────────────────────
for (const p of eachMarkdown(join(ROOT, "skills"))) {
  if (basename(p) !== "SKILL.md") continue;
  const dir = basename(dirname(p));
  const { text, hadBom } = readText(p);
  if (hadBom) err(`skills/${dir}`, "UTF-8 BOM — frontmatter is not parsed, so the skill has no description");

  const fm = frontmatter(text);
  if (!fm.present) {
    err(`skills/${dir}`, "no frontmatter — skill cannot be discovered");
    continue;
  }
  const nameLine = (fm.values || []).find((l) => /^name:/.test(l));
  const declared = nameLine ? nameLine.replace(/^name:\s*/, "").trim() : "";
  if (!declared) err(`skills/${dir}`, "missing `name:`");
  else if (declared !== dir) err(`skills/${dir}`, `name "${declared}" must match the directory name`);

  if (!fm.keys.includes("description")) err(`skills/${dir}`, "missing `description:` — it will never trigger");

  // Non-spec fields are a hard error on claude.ai upload and the Skills API.
  const extra = fm.keys.filter((k) => !SPEC_SKILL_FIELDS.has(k));
  if (extra.length) {
    warn(`skills/${dir}`, `non-spec frontmatter (${extra.join(", ")}) — not portable to claude.ai or the Skills API`);
  }
}

// ── CLAUDE.md rule index points at files that exist ──────────────────────────
const claudeMd = join(ROOT, "CLAUDE.md");
if (existsSync(claudeMd)) {
  const { text, hadBom } = readText(claudeMd);
  if (hadBom) err("CLAUDE.md", "UTF-8 BOM");
  const lineCount = text.split(/\r?\n/).length;
  if (lineCount > 200) err("CLAUDE.md", `${lineCount} lines — over the 200-line limit; it is re-paid in every subagent`);
  for (const m of text.matchAll(/`rules\/([a-z0-9-]+\.md)`/g)) {
    if (!existsSync(join(ROOT, "rules", m[1]))) err("CLAUDE.md", `rule index points at missing rules/${m[1]}`);
  }
}

// ── settings values Claude Code will reject ───────────────────────────────
/**
 * `skillOverrides` accepts exactly four values. Anything else makes Claude Code
 * refuse to parse the WHOLE file: "Invalid value. Expected one of on,
 * name-only, user-invocable-only, off." Permissions, hooks and env in that file
 * all stop taking effect.
 *
 * That happened on 2026-09-06 from a documentation array: profiles.json carries
 * `$`-prefixed comment keys, apply-profile.mjs stripped only `$comment`, and a
 * `$eval-...` block was copied through as a skillOverride VALUE. A comment took
 * out the entire permission layer. Both ends are now guarded -- the writer
 * refuses, and this catches anything that arrives by another route (a hand
 * edit, a plugin, a merge).
 */
const VALID_SKILL_OVERRIDE = new Set(["on", "name-only", "user-invocable-only", "off"]);
// The template is the reviewed, tracked source of truth. The live file is an
// optional machine-local output, so validate it too when running on a machine
// that has one, but never require it in a clean checkout.
const settingsFiles = [
  ["templates/global-settings.json", join(ROOT, "templates", "global-settings.json")],
  ["settings.json", join(ROOT, "settings.json")],
];
for (const [label, settingsPath] of settingsFiles) {
  if (!existsSync(settingsPath)) continue;
  const { text } = readText(settingsPath);
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    err(label, `does not parse as JSON (${e.message}) — the entire file is ignored by Claude Code`);
  }
  for (const [k, v] of Object.entries(parsed?.skillOverrides || {})) {
    if (k.startsWith("$")) {
      err(label, `skillOverrides."${k}" is a documentation key — Claude Code rejects the whole file. Keep comments in profiles.json.`);
    } else if (!VALID_SKILL_OVERRIDE.has(v)) {
      err(label, `skillOverrides."${k}" = ${JSON.stringify(v)} — must be one of ${[...VALID_SKILL_OVERRIDE].join(", ")}`);
    }
  }
}

// ── machine-local absolute paths in distributable config ─────────────────────
/**
 * A hardcoded `C:/Users/<someone>/...` or `/Users/<someone>/...` resolves on
 * exactly one machine and fails silently everywhere else — a hook that points at
 * a path a teammate does not have simply never runs, with no error.
 *
 * CI has always checked this. It was NOT checked locally, which is why one
 * reached master on 2026-09-06: the gate fired after the push instead of before
 * it. A check that only exists in CI teaches people to discover problems late.
 *
 * `//` comment keys are exempt — documentation may legitimately quote a path.
 */
const ABSOLUTE = /(["'])[A-Za-z]:[\\/]|\/Users\/[a-z]|\/home\/[a-z]/;
for (const f of ["templates/global-settings.json", ".mcp.json", "profiles/profiles.json"]) {
  const p = join(ROOT, f);
  if (!existsSync(p)) continue;
  const { text } = readText(p);
  text.split(/\r?\n/).forEach((line, i) => {
    if (!ABSOLUTE.test(line)) return;
    if (/^\s*"(\/\/|\$)/.test(line)) return; // comment or $-prefixed doc key
    err(f, `line ${i + 1}: machine-local absolute path — will not resolve on another machine\n${" ".repeat(36)}${line.trim().slice(0, 100)}`);
  });
}

// ── report ───────────────────────────────────────────────────────────────────
const pad = (s) => s.padEnd(34);
console.log(`\nPlatform configuration validation — ${ROOT}\n${"=".repeat(88)}`);
if (errors.length) {
  console.log(`\nERRORS (${errors.length}) — these fail silently at runtime:\n`);
  for (const e of errors) console.log(`  ${pad(e.file)} ${e.msg}`);
}
if (warnings.length) {
  console.log(`\nWARNINGS (${warnings.length}):\n`);
  for (const w of warnings) console.log(`  ${pad(w.file)} ${w.msg}`);
}
if (!errors.length && !warnings.length) console.log("\nAll rules, agents, and skills are structurally valid.\n");
else console.log("");

if (ciMode && errors.length) process.exit(1);
