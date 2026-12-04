#!/usr/bin/env node
/**
 * fix-local-paths.mjs — repair hook commands that a plugin rewrote to an
 * absolute, machine-local path.
 *
 * Why this exists rather than "just edit settings.json": the context-mode
 * plugin re-deploys its cache-heal hook with a hardcoded
 * `"C:/Program Files/nodejs/node.exe" "C:/Users/<name>/.claude/..."` command,
 * and it has done so three times since 2026-09-06 — each time after the entry
 * was corrected AND committed. Hand-editing a file that something else keeps
 * rewriting is not a fix, it is a chore with a decay rate.
 *
 * The damage is silent on anyone else's machine: a hook pointing at a path they
 * do not have simply never runs. No error, no warning.
 *
 * Scope is deliberately narrow. It rewrites ONLY hook `command` strings, and
 * ONLY into `~`-relative form, matching the eleven sibling hooks that already
 * work that way. It does not touch permissions, env, or anything it cannot
 * repair unambiguously — "$HOME is where this user's home is" is not a guess,
 * but almost every other absolute path would be.
 *
 *   node scripts/fix-local-paths.mjs            # report
 *   node scripts/fix-local-paths.mjs --write    # repair
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const write = process.argv.includes("--write");
const target = join(ROOT, "settings.json");

if (!existsSync(target)) {
  console.error(`No ${target}`);
  process.exit(1);
}

const raw = stripBom(readFileSync(target, "utf8"));
const doc = JSON.parse(raw);

/**
 * `<abs>/.claude/<rest>`  ->  `bash -c "node ~/.claude/<rest>"`
 *
 * The bash -c wrapper is NOT stylistic. context-mode's selfHealCacheHealHook()
 * reads the FIRST token of the command, and if its basename is `node` it calls
 * existsSync() on it. A bare `node` is not a file path, so the check reports
 * "stale" and rewrites the command back to an absolute one -- every session.
 *
 * That is what actually caused the three "recurrences" on 2026-09-06: the
 * portable form `node ~/.claude/...` guaranteed its own rewrite. Verified
 * directly against their cache-heal-utils.mjs:
 *
 *   node ~/.claude/...          -> extractNodePath "node"  -> REWRITTEN
 *   "C:/.../node.exe" "C:/..."  -> exists          -> stable, machine-local
 *   bash -c "node ~/.claude/..." -> extractNodePath null   -> stable, portable
 *
 * Leading with `bash` makes extractNodePath return null, so the staleness test
 * never fires and the command survives untouched. It also matches the eleven
 * sibling hooks in settings.json, which all invoke through bash already.
 */
function repair(cmd) {
  if (typeof cmd !== "string") return null;
  const m = cmd.match(/[A-Za-z]:[\/](?:.*?[\/])?\.claude[\/](.+?)(?:"|$)/);
  if (!m) return null;
  const rel = m[1].split(String.fromCharCode(92)).join("/").replace(/"$/, "");
  return `bash -c "node ~/.claude/${rel}"`;
}

const found = [];
for (const [event, groups] of Object.entries(doc.hooks || {})) {
  for (const g of groups || []) {
    for (const h of g.hooks || []) {
      const fixed = repair(h.command);
      if (!fixed || fixed === h.command) continue;
      found.push({ event, from: h.command, to: fixed });
      if (write) h.command = fixed;
    }
  }
}

if (!found.length) {
  console.log("\nNo machine-local hook paths. Nothing to repair.\n");
  process.exit(0);
}

console.log(`\n${found.length} machine-local hook path(s) in settings.json:\n`);
for (const f of found) {
  console.log(`  ${f.event}`);
  console.log(`    from  ${f.from}`);
  console.log(`    to    ${f.to}`);
}

if (!write) {
  console.log("\nRe-run with --write to repair.\n");
  process.exit(1);
}

writeFileSync(target, JSON.stringify(doc, null, 2) + "\n", "utf8");
console.log(
  [
    "",
    "Repaired into the STABLE form, which context-mode's self-heal leaves alone.",
    "If this recurs, their staleness test has changed - re-read",
    "plugins/marketplaces/context-mode/hooks/cache-heal-utils.mjs before",
    "assuming the command is at fault.",
    "",
  ].join(String.fromCharCode(10)),
);
