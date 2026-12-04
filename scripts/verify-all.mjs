#!/usr/bin/env node
/**
 * verify-all.mjs — run every gate this platform has, in one command.
 *
 * The checks existed before this script did; what was missing was a single
 * answer to "is the setup healthy right now". Twelve commands nobody remembers
 * is the same as no checks at all — the point of a gate is that running it is
 * cheaper than wondering.
 *
 * This is what CI runs, minus the jobs that need a GitHub runner. Run it before
 * committing platform changes, after pulling someone else's, and on a new
 * laptop once setup is done.
 *
 *   node scripts/verify-all.mjs
 *   node scripts/verify-all.mjs --ci     # exit 1 if any gate fails
 */

import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const ciMode = process.argv.includes("--ci");

/**
 * Ordered cheapest-and-most-fundamental first: a BOM or a JSON parse failure
 * makes every check after it meaningless, so surfacing that first saves reading
 * a wall of downstream noise.
 */
const GATES = [
  {
    name: "All JSON parses",
    why: "a UTF-8 BOM makes JSON.parse fail and silently zeroes every measurement downstream",
    run: [process.execPath, ["-e", `["templates/global-settings.json",".mcp.json","profiles/profiles.json","mcp-lock.json"].forEach(f=>{const s=require("fs").readFileSync(f,"utf8");JSON.parse(s.charCodeAt(0)===0xFEFF?s.slice(1):s)})`]],
  },
  { name: "Config is structurally valid", why: "rules without paths:, agents on dead models, skills whose name != directory", run: [process.execPath, ["scripts/validate-config.mjs", "--ci"]] },
  { name: "Context and runtime budgets", why: "over the skill budget, descriptions are dropped with no error", run: [process.execPath, ["scripts/context-budget.mjs", "--ci"]] },
  { name: "Deprecated-API detector self-test", why: "an untested detector is an assertion, not a gate", run: [process.execPath, ["scripts/check-deprecated-api.mjs", "--test"]] },
  { name: "No deprecated params or stale model IDs", why: "both are accepted silently and degrade quality or cost", run: [process.execPath, ["scripts/check-deprecated-api.mjs", "--ci"]] },
  { name: "Skill inventory is routable", why: "truncated descriptions and duplicate names break routing outright", run: [process.execPath, ["scripts/skill-audit.mjs", "--ci"]] },
  { name: "Enforcement hooks still fire", why: "a hook that stops working is a security regression with no symptom", run: [process.execPath, ["tests/hooks.test.mjs"]] },
  { name: "Supply-chain inventory builds", why: "plugins and MCP servers execute arbitrary code as you", run: [process.execPath, ["scripts/sbom.mjs", "--offline"]] },
  { name: "Profiles load and resolve", why: "a broken profiles.json breaks per-repo capability for everyone", run: [process.execPath, ["scripts/apply-profile.mjs", "--list"]] },
  { name: "Plugin install list generates", why: "the list a new laptop follows must come from profiles.json, not a README", run: [process.execPath, ["scripts/apply-profile.mjs", "--install-all"]] },
  { name: "Install matches the baseline", why: "permission mode is user-scope only, so drift here is invisible", run: [process.execPath, ["scripts/install.mjs", "--verify"]] },
];

/** Optional: only meaningful once the GitHub MCP binary is installed. */
if (existsSync(join(REPO, "scripts", "install-github-mcp.mjs"))) {
  GATES.push({
    name: "GitHub MCP binary and token",
    why: "the remote endpoint cannot be used; the local binary needs a PAT in the environment",
    run: [process.execPath, ["scripts/install-github-mcp.mjs", "--check"]],
    optional: true,
  });
}

const results = [];
console.log(`\nPlatform verification — ${REPO}\n${"=".repeat(78)}\n`);

for (const g of GATES) {
  process.stdout.write(`  ${g.name.padEnd(44)}`);
  const r = spawnSync(g.run[0], g.run[1], { cwd: REPO, encoding: "utf8", shell: false });
  const ok = (r.status ?? 1) === 0;
  console.log(ok ? "PASS" : g.optional ? "SKIP" : "FAIL");
  results.push({ ...g, ok, out: `${r.stdout || ""}${r.stderr || ""}` });
}

const failed = results.filter((r) => !r.ok && !r.optional);
const skipped = results.filter((r) => !r.ok && r.optional);

if (failed.length) {
  console.log(`\n${"=".repeat(78)}\nFAILURES\n`);
  for (const f of failed) {
    console.log(`  ${f.name}`);
    console.log(`    why it exists: ${f.why}`);
    for (const line of f.out.split("\n").filter(Boolean).slice(-12)) console.log(`    ${line}`);
    console.log("");
  }
}

console.log(
  `\n${results.length - failed.length - skipped.length}/${results.length - skipped.length} gates passed` +
    (skipped.length ? `, ${skipped.length} optional skipped` : "") +
    (failed.length ? "" : " — platform is healthy.") +
    "\n",
);

if (ciMode && failed.length) process.exit(1);
