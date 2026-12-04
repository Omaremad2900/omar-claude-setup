#!/usr/bin/env node
/**
 * install.mjs — set up this platform on one engineer's machine.
 *
 * Why this exists: some settings genuinely cannot be shared through the repo.
 * `permissions.defaultMode` values `auto` and `bypassPermissions` are ignored
 * from project and local settings — they are only honoured in the user-scope
 * ~/.claude/settings.json. So a committed config physically cannot normalise
 * permission mode across a team. One engineer on `auto` and another on bypass
 * is irreproducible behaviour, and no amount of shared config fixes it.
 *
 * On individual plans there is no admin console to push settings, so the
 * mechanism is this: everyone runs one command.
 *
 *   node scripts/install.mjs              # apply, backing up first
 *   node scripts/install.mjs --dry-run    # show the diff, change nothing
 *   node scripts/install.mjs --verify     # check an existing install
 *
 * Non-destructive: it merges, never overwrites. Personal keys it does not own
 * are preserved. A timestamped backup is written before any change.
 */

import { readFileSync, writeFileSync, existsSync, copyFileSync, mkdirSync, readdirSync } from "node:fs";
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

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const HOME = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
const SETTINGS = join(HOME, "settings.json");

const rawArgs = process.argv.slice(2);
const argv = new Set(rawArgs);
const dryRun = argv.has("--dry-run");
const verifyOnly = argv.has("--verify");
const migrateTo = (() => {
  const i = rawArgs.indexOf("--migrate");
  return i === -1 ? null : rawArgs[i + 1] || null;
})();

/**
 * The user-scope settings this platform owns. Everything else in the file is
 * the engineer's own and is left alone.
 *
 * Deliberately small: the more this owns, the more it fights personal
 * preference, and a setup people fight is a setup people bypass.
 */
const OWNED = {
  permissions: {
    // Only settable at user scope — the whole reason this script exists.
    defaultMode: "auto",
    blockReadsOutsideWorkingDirectories: true,
  },
  env: {
    // MCP servers cold-start slowly on Windows; the 30s default times them out.
    MCP_TIMEOUT: "120000",
    MCP_TOOL_TIMEOUT: "180000",
    MAX_MCP_OUTPUT_TOKENS: "25000",
    ENABLE_TOOL_SEARCH: "1",
    MCP_PROTOCOL_NEGOTIATION: "auto",
    // Local-only telemetry: Prometheus exporter on localhost, no collector.
    CLAUDE_CODE_ENABLE_TELEMETRY: "1",
    OTEL_METRICS_EXPORTER: "prometheus",
    OTEL_LOG_TOOL_DETAILS: "1",
    // The only credential scrubbing available without an OS sandbox.
    CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1",
  },
  effortLevel: "high",
  skipDangerousModePermissionPrompt: false,
};

const readJson = (p, fb = null) => {
  try {
    return JSON.parse(stripBom(readFileSync(p, "utf8")));
  } catch {
    return fb;
  }
};

/** Deep-merge only the keys we own; never remove anything. */
function mergeOwned(current, owned, path = [], changes = []) {
  for (const [k, v] of Object.entries(owned)) {
    const here = [...path, k];
    if (v && typeof v === "object" && !Array.isArray(v)) {
      current[k] = current[k] && typeof current[k] === "object" ? current[k] : {};
      mergeOwned(current[k], v, here, changes);
    } else if (current[k] !== v) {
      changes.push({ key: here.join("."), from: current[k], to: v });
      current[k] = v;
    }
  }
  return changes;
}

function checkPrereqs() {
  const problems = [];

  const ver = spawnSync("claude", ["--version"], { encoding: "utf8", shell: true });
  const v = (ver.stdout || "").match(/(\d+)\.(\d+)\.(\d+)/);
  if (!v) {
    problems.push("claude CLI not found on PATH — install it first");
  } else {
    const [maj, min, pat] = [Number(v[1]), Number(v[2]), Number(v[3])];
    // auto mode on native Windows needs 2.1.233+
    const tooOld = maj < 2 || (maj === 2 && (min < 1 || (min === 1 && pat < 233)));
    if (tooOld) problems.push(`claude ${v[0]} is too old — auto mode needs 2.1.233 or newer`);
  }

  const node = process.versions.node.split(".").map(Number);
  if (node[0] < 20) problems.push(`Node ${process.versions.node} — 20+ required`);

  if (!existsSync(HOME)) problems.push(`${HOME} does not exist — run 'claude' once to create it`);

  return problems;
}

// ── migrate: separate the source repo from the installed instance (T58) ──────
/**
 * Today ~/.claude is BOTH the git repo and the live Claude Code config. That
 * conflation is why an untracked-file deletion on 2026-09-05 destroyed work git
 * could not recover: runtime state and source shared one directory, so the
 * safety net only covered half of it.
 *
 * This performs the safe half of the split — it makes a proper source clone
 * elsewhere and verifies it — and it deliberately does NOT touch ~/.claude.
 * Cutting over is a decision with consequences for a live setup, so it stays a
 * human's call; the command prints exactly what that call involves.
 *
 * A local `git clone` is the right tool: it carries every tracked file and the
 * full history, and leaves behind precisely what should not be in source —
 * sessions, projects, telemetry, plugin cache, credentials.
 */
if (migrateTo) {
  const dest = resolve(migrateTo.replace(/^~/, homedir()));
  console.log(`\nSeparating platform source from the installed instance (plan task T58)\n${"=".repeat(72)}`);
  console.log(`  source repo (now)   ${REPO}`);
  console.log(`  installed instance  ${HOME}`);
  console.log(`  new source clone    ${dest}\n`);

  if (resolvePath(REPO) !== resolvePath(HOME)) {
    console.log("Source and instance are already separate — nothing to migrate.\n");
    process.exit(0);
  }
  if (existsSync(dest)) {
    console.error(`Refusing to write into an existing directory: ${dest}\nChoose a path that does not exist yet.\n`);
    process.exit(1);
  }

  const status = spawnSync("git", ["status", "--porcelain"], { cwd: REPO, encoding: "utf8", shell: true });
  if ((status.status ?? 1) !== 0) {
    console.error(`${REPO} is not a git repository — migrate expects tracked history to clone.\n`);
    process.exit(1);
  }
  const dirty = (status.stdout || "").split("\n").filter((l) => l.trim() && !l.startsWith("??"));
  const untracked = (status.stdout || "").split("\n").filter((l) => l.startsWith("??"));
  if (dirty.length) {
    console.error(`${dirty.length} uncommitted change(s). Commit them first — a clone only carries what git knows about:\n`);
    for (const d of dirty.slice(0, 20)) console.error(`  ${d}`);
    console.error("");
    process.exit(1);
  }
  if (untracked.length) {
    console.log(`Note: ${untracked.length} untracked path(s) will NOT be carried into the clone.`);
    console.log(`      That is correct for runtime state, and a data-loss risk for anything else.`);
    console.log(`      Check this list before cutting over:\n`);
    for (const u of untracked.slice(0, 20)) console.log(`  ${u}`);
    if (untracked.length > 20) console.log(`  … and ${untracked.length - 20} more`);
    console.log("");
  }

  if (dryRun) {
    console.log(`--dry-run: would clone ${REPO} → ${dest}\n`);
    process.exit(0);
  }

  const clone = spawnSync("git", ["clone", REPO, dest], { encoding: "utf8", shell: true });
  if ((clone.status ?? 1) !== 0) {
    console.error(`Clone failed:\n${clone.stderr || clone.stdout}`);
    process.exit(1);
  }
  const fileCount = spawnSync("git", ["ls-files"], { cwd: dest, encoding: "utf8", shell: true });
  const tracked = (fileCount.stdout || "").split("\n").filter(Boolean).length;
  console.log(`Cloned. ${tracked} tracked files in ${dest}\n`);

  console.log(
    [
      "Nothing in ~/.claude was changed. To finish the cutover, from the NEW clone:",
      "",
      `  cd ${dest}`,
      "  node scripts/validate-config.mjs        # the clone is structurally sound",
      "  node scripts/context-budget.mjs         # budgets measured against the live instance",
      "  node tests/hooks.test.mjs               # guards still fire",
      "  node scripts/install.mjs                # installs content INTO ~/.claude",
      "",
      "From then on:",
      `  - Edit the platform in ${dest}, commit there, run install.mjs to apply.`,
      "  - Treat ~/.claude as generated output. Do not edit it directly.",
      "  - Its .git directory becomes redundant; remove it only once you are confident,",
      "    and only after confirming the clone has every commit (git log --oneline | wc -l).",
      "",
    ].join("\n"),
  );
  process.exit(0);
}

// ── verify ───────────────────────────────────────────────────────────────────
if (verifyOnly) {
  const s = readJson(SETTINGS, {});
  const drift = mergeOwned(structuredClone(s), OWNED);
  console.log(`\nVerifying ${SETTINGS}\n`);
  const prereq = checkPrereqs();
  for (const p of prereq) console.log(`  ✗ ${p}`);
  if (drift.length) {
    console.log(`  ✗ ${drift.length} setting(s) differ from the platform baseline:`);
    for (const d of drift) console.log(`      ${d.key}: ${JSON.stringify(d.from)} → ${JSON.stringify(d.to)}`);
  } else {
    console.log("  ✓ settings match the platform baseline");
  }
  const budget = spawnSync(process.execPath, [join(HERE, "context-budget.mjs"), "--ci"], { encoding: "utf8" });
  console.log((budget.status ?? 0) === 0 ? "  ✓ context budgets within limits" : "  ✗ context budgets exceeded");
  const ok = !prereq.length && !drift.length && (budget.status ?? 0) === 0;
  console.log(ok ? "\nInstall is healthy.\n" : "\nRun 'node scripts/install.mjs' to fix.\n");
  process.exit(ok ? 0 : 1);
}

// ── install ──────────────────────────────────────────────────────────────────
console.log(`\nInstalling platform settings into ${SETTINGS}`);

const problems = checkPrereqs();
if (problems.length) {
  console.error("\nPrerequisites not met:");
  for (const p of problems) console.error(`  ✗ ${p}`);
  console.error("");
  process.exit(1);
}

const current = readJson(SETTINGS, {});
const changes = mergeOwned(current, OWNED);

if (!changes.length) {
  console.log("\nAlready up to date — nothing to change.\n");
} else {
  console.log(`\n${changes.length} change(s):\n`);
  for (const c of changes) {
    console.log(`  ${c.key.padEnd(52)} ${JSON.stringify(c.from ?? null)} → ${JSON.stringify(c.to)}`);
  }

  if (dryRun) {
    console.log("\n--dry-run: nothing written.\n");
    process.exit(0);
  }

  if (existsSync(SETTINGS)) {
    const backupDir = join(HOME, "backups");
    mkdirSync(backupDir, { recursive: true });
    const backup = join(backupDir, `settings.${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
    copyFileSync(SETTINGS, backup);
    console.log(`\nBacked up to ${backup}`);
  }
  writeFileSync(SETTINGS, JSON.stringify(current, null, 2) + "\n", "utf8");
  console.log("Written.");
}

// ── install platform content ─────────────────────────────────────────────────
/**
 * Directories the platform owns. Everything else in ~/.claude — sessions,
 * projects, telemetry, plugin cache, credentials — belongs to the installed
 * instance and is never touched.
 */
const CONTENT = ["rules", "agents", "commands", "skills", "hooks", "profiles", "scripts", "templates", "references"];
const CONTENT_FILES = ["CLAUDE.md", ".mcp.json", "README.md"];

/** Same path on both sides means the repo IS the installed instance. */
const inPlace = resolvePath(REPO) === resolvePath(HOME);

function resolvePath(p) {
  return p.replace(/[\\/]+$/, "").toLowerCase();
}

function copyTree(src, dest, stats) {
  if (!existsSync(src)) return;
  mkdirSync(dest, { recursive: true });
  for (const entry of readdirSync(src, { withFileTypes: true })) {
    const s = join(src, entry.name);
    const d = join(dest, entry.name);
    if (entry.isDirectory()) {
      copyTree(s, d, stats);
    } else {
      // Skip anything that is instance state rather than platform source.
      if (/^\.(env|credentials)/.test(entry.name)) continue;
      const changed = !existsSync(d) || readFileSync(s, "utf8") !== readFileSync(d, "utf8");
      copyFileSync(s, d);
      if (changed) stats.changed++;
      stats.total++;
    }
  }
}

if (inPlace) {
  console.log(
    `\nRepo is the installed instance (${HOME}) — skipping content copy.` +
      `\n  On a teammate's machine the repo is cloned elsewhere and content is installed.` +
      `\n  Separating the two here is plan task T58.`,
  );
} else if (dryRun) {
  console.log(`\n--dry-run: would install ${CONTENT.length} directories into ${HOME}\n`);
} else {
  console.log(`\nInstalling platform content into ${HOME}…`);
  const stats = { total: 0, changed: 0 };
  for (const dir of CONTENT) copyTree(join(REPO, dir), join(HOME, dir), stats);
  for (const f of CONTENT_FILES) {
    const s = join(REPO, f);
    if (!existsSync(s)) continue;
    const d = join(HOME, f);
    const changed = !existsSync(d) || readFileSync(s, "utf8") !== readFileSync(d, "utf8");
    copyFileSync(s, d);
    if (changed) stats.changed++;
    stats.total++;
  }
  console.log(`  ${stats.total} files installed (${stats.changed} new or changed)`);
}

// Lean plugin baseline — keeps the skill listing inside its budget.
console.log("\nApplying lean plugin baseline…");
const prof = spawnSync(process.execPath, [join(HERE, "apply-profile.mjs"), "--baseline"], { encoding: "utf8" });
process.stdout.write(prof.stdout || "");

console.log(
  [
    "",
    "Next, and these cannot be automated:",
    "  1. /mcp          authenticate github, vercel, expo (browser OAuth)",
    "  2. claude doctor confirm a clean install",
    "  3. Open a project and accept the folder-trust prompt",
    "",
    "Per project, opt into the capability profiles it needs:",
    "  node scripts/apply-profile.mjs backend ai --project <path>",
    "",
    "Verify at any time:  node scripts/install.mjs --verify",
    "",
  ].join("\n"),
);
