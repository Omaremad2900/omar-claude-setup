#!/usr/bin/env node
/**
 * apply-profile.mjs — turn capability profiles on for one project.
 *
 * Claude Code has no native profile feature. The supported mechanism is that
 * PROJECT settings override USER settings for `enabledPlugins`, so:
 *
 *   ~/.claude/settings.json      every optional plugin = false   (lean default)
 *   <repo>/.claude/settings.json the profiles this repo needs = true
 *
 * That is what keeps the skill listing inside its 1%-of-context budget: a
 * backend service never loads Expo's 24 mobile skills.
 *
 * Usage:
 *   node scripts/apply-profile.mjs --list
 *   node scripts/apply-profile.mjs backend ai --project C:/repos/my-api
 *   node scripts/apply-profile.mjs --baseline        # set the lean user-scope default
 *
 * `core` is always included. Writing is additive: keys this script does not own
 * are preserved, and it prints a diff before writing.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";

/**
 * Windows tooling (PowerShell Set-Content -Encoding utf8, some editors) writes a
 * UTF-8 BOM. JSON.parse rejects it outright, and markdown frontmatter is only
 * recognised when `---` is the very first character - so a BOM silently disables
 * both. Strip it on every read rather than trusting the writer.
 */
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

/**
 * Re-measure after any change. Profiles exist to keep the skill listing under
 * 1% of the context window; a change that silently blows that budget causes
 * Claude Code to drop skill descriptions with no error, so it must be visible
 * at the moment you make it.
 */
function reportBudget() {
  const script = join(dirname(fileURLToPath(import.meta.url)), "context-budget.mjs");
  if (!existsSync(script)) return;
  const r = spawnSync(process.execPath, [script], { encoding: "utf8" });
  const lines = (r.stdout || "").split("\n").filter((l) => /Skill listing|Always-loaded|All budgets|BUDGET EXCEEDED/.test(l));
  if (lines.length) console.log(`\n${lines.join("\n")}`);
  if ((r.status ?? 0) !== 0) {
    console.log(
      `\n  Over budget. Claude Code will NOT error - it silently drops descriptions of the\n` +
        `  skills you use least, so they quietly stop triggering. Narrow the profiles, or\n` +
        `  accept the tradeoff knowingly.`,
    );
  }
}

const HERE = dirname(fileURLToPath(import.meta.url));
const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const PROFILES_PATH = join(HERE, "..", "profiles", "profiles.json");

const readJson = (p, fallback = null) => {
  try {
    return JSON.parse(stripBom(readFileSync(p, "utf8")));
  } catch {
    return fallback;
  }
};

const cfg = readJson(PROFILES_PATH);
if (!cfg) {
  console.error(`Cannot read ${PROFILES_PATH}`);
  process.exit(1);
}
const PROFILES = cfg.profiles;

const argv = process.argv.slice(2);
const flag = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? null : (argv[i + 1] ?? true);
};
const wantList = argv.includes("--list");
const wantInstallAll = argv.includes("--install-all");
const wantVerify = argv.includes("--verify");
const wantBaseline = argv.includes("--baseline");
const wantAll = argv.includes("--all");
const projectArg = flag("--project");
const explicitNames = argv.filter((a) => !a.startsWith("--") && a !== projectArg);
// --all means every profile. Honest about the cost: this is the configuration
// that put the skill listing 49% over budget in the first place.
const names = wantAll ? Object.keys(PROFILES).filter((n) => n !== "core") : explicitNames;

/** Every plugin this system knows about, across all profiles. */
const allPlugins = new Set(Object.values(PROFILES).flatMap((p) => p.plugins));

// Claude Code expects a marketplace source (GitHub repo, URL, or local path),
// not the marketplace identifier used in plugin IDs.
const MARKETPLACE_SOURCES = {
  "claude-plugins-official": "anthropics/claude-plugins-official",
  "anthropic-agent-skills": "anthropics/skills",
  "context-mode": "mksglu/context-mode",
  "ui-ux-pro-max-skill": "nextlevelbuilder/ui-ux-pro-max-skill",
  impeccable: "pbakaus/impeccable",
  "taste-skill": "Leonxlnx/taste-skill",
};

if (wantList) {
  console.log(`\nProfiles (from ${PROFILES_PATH})\n${"=".repeat(72)}`);
  for (const [name, p] of Object.entries(PROFILES)) {
    console.log(`\n  ${name}${name === "core" ? "  (always applied)" : ""}`);
    console.log(`    ${p.description}`);
    for (const pl of p.plugins) console.log(`      - ${pl}`);
  }
  console.log(
    `\nApply to a repo:      node scripts/apply-profile.mjs <profile...> --project <path>` +
      `\nEverything, one repo: node scripts/apply-profile.mjs --all --project <path>` +
      `\nLean global default:  node scripts/apply-profile.mjs --baseline` +
      `\nEverything, global:   node scripts/apply-profile.mjs --baseline --all   (over budget - see note)\n`,
  );
  reportBudget();
  process.exit(0);
}

// --- install-all: put every plugin on disk, once per machine ----------------
/**
 * Enabling and installing are different things, and confusing them is the single
 * most likely way a teammate's setup fails.
 *
 *   installing  puts a plugin's code on THIS machine's disk
 *   enabling    decides which of the installed plugins load in a given repo
 *
 * A committed <repo>/.claude/settings.json can only do the second. If it says
 * `"expo@...": true` and this machine never installed expo, the line points at
 * nothing — no error, no warning, the skills simply never appear and the
 * engineer concludes the setup is broken.
 *
 * So every engineer installs EVERY plugin once, including ones they will never
 * enable. This prints (or runs) that list straight from profiles.json, so it
 * cannot drift out of date the way a hand-maintained README list does.
 */
if (wantInstallAll) {
  const marketplaces = [...new Set([...allPlugins].map((p) => p.split("@")[1]).filter(Boolean))];
  const doRun = argv.includes("--run");

  console.log(`\n${allPlugins.size} plugin(s) across ${Object.keys(PROFILES).length} profiles.\n`);
  if (!doRun) {
    console.log("Run these once per machine, or re-run this with --run to execute them:\n");
    for (const m of marketplaces) {
      const source = MARKETPLACE_SOURCES[m];
      console.log(`claude plugin marketplace add ${source || m}`);
    }
    console.log("");
    for (const p of [...allPlugins].sort()) console.log(`claude plugin install ${p}`);
    console.log(
      `\nInstalling does NOT enable. Everything optional stays off until a repo opts in` +
        `\nvia its committed .claude/settings.json. See --list.\n`,
    );
    process.exit(0);
  }

  let failed = 0;
  for (const m of marketplaces) {
    const source = MARKETPLACE_SOURCES[m];
    if (!source) {
      console.log(`marketplace add ${m} … no source mapping`);
      failed++;
      continue;
    }
    process.stdout.write(`marketplace add ${m} … `);
    const r = spawnSync("claude", ["plugin", "marketplace", "add", source], { encoding: "utf8", shell: true });
    console.log((r.status ?? 1) === 0 ? "ok" : "already present or failed");
  }
  for (const p of [...allPlugins].sort()) {
    process.stdout.write(`install ${p.padEnd(46)} … `);
    const r = spawnSync("claude", ["plugin", "install", p], { encoding: "utf8", shell: true });
    const ok = (r.status ?? 1) === 0;
    console.log(ok ? "ok" : "FAILED");
    if (!ok) failed++;
  }
  console.log(
    failed
      ? `\n${failed} install(s) failed. Re-run, or install those by hand.\n`
      : `\nAll plugins installed. They are OFF by default — repos opt in.\n`,
  );
  process.exit(failed ? 1 : 0);
}

// --- verify: does this repo enable anything that is not installed? ----------
/**
 * The silent failure described above, made loud. Compares a repo's
 * `enabledPlugins` against what is actually on this machine's disk.
 */
if (wantVerify) {
  const root = resolve(projectArg && projectArg !== true ? projectArg : process.cwd());
  const projPath = join(root, ".claude", "settings.json");
  const proj = readJson(projPath);
  if (!proj) {
    console.error(`No ${projPath} — this repo has not opted into any profile.\n` + `Set one: node scripts/apply-profile.mjs <profile...> --project ${root}\n`);
    process.exit(1);
  }
  const wanted = Object.entries(proj.enabledPlugins || {})
    .filter(([, v]) => v === true)
    .map(([k]) => k);

  const manifest = readJson(join(CLAUDE_HOME, "plugins", "installed_plugins.json")) || {};
  const installed = new Set(Object.keys(manifest.plugins || {}));

  const missing = wanted.filter((p) => !installed.has(p));
  console.log(`\nRepo:      ${root}`);
  console.log(`Enabled:   ${wanted.length} plugin(s)`);
  console.log(`Installed: ${wanted.length - missing.length} of those present on this machine\n`);

  if (!missing.length) {
    console.log("Every plugin this repo enables is installed locally.\n");
    process.exit(0);
  }
  console.log(`${missing.length} enabled but NOT installed — their skills will silently never appear:\n`);
  for (const p of missing) console.log(`  ${p}`);
  console.log(`\nFix:  node scripts/apply-profile.mjs --install-all --run\n`);
  process.exit(1);
}

// --- baseline: make the USER scope lean -------------------------------------
if (wantBaseline) {
  const userSettingsPath = join(CLAUDE_HOME, "settings.json");
  const s = readJson(userSettingsPath);
  if (!s) {
    console.error(`Cannot read ${userSettingsPath}`);
    process.exit(1);
  }
  const before = { ...(s.enabledPlugins || {}) };
  s.enabledPlugins = s.enabledPlugins || {};

  // --baseline        -> core only (lean default, keeps budgets green)
  // --baseline --all  -> everything on globally (max capability, over budget)
  const onSet = wantAll ? allPlugins : new Set(PROFILES.core.plugins);
  const changed = [];
  for (const p of allPlugins) {
    const target = onSet.has(p);
    if (s.enabledPlugins[p] !== target) {
      changed.push(`${target ? "enable " : "disable"}  ${p}`);
      s.enabledPlugins[p] = target;
    }
  }
  // Duplicate-skill suppression belongs at user scope.
  // This is tracked as its own change set: until 2026-09-05 the early-exit below
  // fired whenever the plugin list already matched, so new suppressions were
  // computed, assigned in memory, and then never written. Silent no-op — the same
  // failure class the rest of this platform exists to catch.
  // Strip EVERY $-prefixed key, not just $comment. On 2026-09-06 a `$eval-...`
  // documentation array reached settings.json as a skillOverrides VALUE, and
  // Claude Code refused to parse the whole file: "Invalid value. Expected one of
  // on, name-only, user-invocable-only, off." The blast radius was the entire
  // settings file -- permissions, hooks and env silently not in effect -- from a
  // comment. `$` is the convention for documentation in these configs, so honour
  // the convention rather than enumerating key names one at a time.
  const suppressed = Object.fromEntries(
    Object.entries(cfg.suppressedSkills || {}).filter(([k]) => !k.startsWith("$")),
  );
  const VALID_OVERRIDE = new Set(["on", "name-only", "user-invocable-only", "off"]);
  const badOverride = Object.entries(suppressed).filter(([, v]) => !VALID_OVERRIDE.has(v));
  if (badOverride.length) {
    const detail = badOverride.map(([k, v]) => `  ${k}: ${JSON.stringify(v)}`).join(String.fromCharCode(10));
    console.error(
      [
        "",
        `Refusing to write: ${badOverride.length} invalid skillOverride value(s) in profiles.json.`,
        detail,
        "",
        `Valid values: ${[...VALID_OVERRIDE].join(", ")}`,
        "Writing one of these breaks settings.json parsing entirely -- permissions,",
        "hooks and env in that file all stop taking effect.",
        "",
      ].join(String.fromCharCode(10)),
    );
    process.exit(1);
  }
  const priorOverrides = s.skillOverrides || {};
  const skillChanged = Object.entries(suppressed).filter(([k, v]) => priorOverrides[k] !== v);
  s.skillOverrides = { ...priorOverrides, ...suppressed };

  if (!changed.length && !skillChanged.length) {
    console.log("Baseline already applied — no changes.");
    process.exit(0);
  }
  console.log(`\nBaseline changes to ${userSettingsPath}:\n`);
  for (const [k, v] of skillChanged) console.log(`  suppress  ${k}  ->  ${v}`);
  for (const c of changed) console.log(`  ${c}`);
  writeFileSync(userSettingsPath, JSON.stringify(s, null, 2) + "\n", "utf8");
  console.log(
    wantAll
      ? `\nWritten. EVERY profile is now on globally — maximum capability, no per-project opt-in.`
      : `\nWritten. Optional plugins are now OFF by default and enabled per project.` +
          `\nRe-enable one everywhere with: claude plugin enable <name>@<marketplace>`,
  );
  console.log(`Previous enabledPlugins had ${Object.keys(before).length} entries.`);
  reportBudget();
  process.exit(0);
}

// --- apply profiles to a project --------------------------------------------
if (!names.length) {
  console.error(
    "Name at least one profile, or pass --all / --list / --baseline.\n" +
      `Known profiles: ${Object.keys(PROFILES).join(", ")}`,
  );
  process.exit(1);
}
const unknown = names.filter((n) => !PROFILES[n]);
if (unknown.length) {
  console.error(`Unknown profile(s): ${unknown.join(", ")}\nKnown: ${Object.keys(PROFILES).join(", ")}`);
  process.exit(1);
}

const projectRoot = resolve(projectArg && projectArg !== true ? projectArg : process.cwd());
if (!existsSync(projectRoot)) {
  console.error(`No such directory: ${projectRoot}`);
  process.exit(1);
}

const selected = new Set(["core", ...names]);
const enable = new Set(Object.entries(PROFILES).flatMap(([n, p]) => (selected.has(n) ? p.plugins : [])));

const settingsDir = join(projectRoot, ".claude");
const settingsPath = join(settingsDir, "settings.json");
const project = readJson(settingsPath, {});
project.enabledPlugins = project.enabledPlugins || {};

const changes = [];
for (const p of allPlugins) {
  const target = enable.has(p);
  // Only write the ones this project needs ON; leave the rest to the lean user default.
  if (target && project.enabledPlugins[p] !== true) {
    changes.push(`enable   ${p}`);
    project.enabledPlugins[p] = true;
  } else if (!target && project.enabledPlugins[p] === true) {
    changes.push(`disable  ${p}   (not in selected profiles)`);
    delete project.enabledPlugins[p];
  }
}

console.log(`\nProject: ${projectRoot}`);
console.log(`Profiles: ${[...selected].join(", ")}\n`);
if (!changes.length) {
  console.log("Already matches — no changes.\n");
  process.exit(0);
}
for (const c of changes) console.log(`  ${c}`);

mkdirSync(settingsDir, { recursive: true });
writeFileSync(settingsPath, JSON.stringify(project, null, 2) + "\n", "utf8");
console.log(
  `\nWritten to ${settingsPath}` +
    `\nCommit it so the whole team gets the same capability set for this repo.` +
    `\nNote: each engineer must still have the plugin installed — project settings toggle what is` +
    `\ninstalled, they do not install it. Run 'claude plugin install <name>@<marketplace>' once.`,
);
reportBudget();
