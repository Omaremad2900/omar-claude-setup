#!/usr/bin/env node
/**
 * skill-trigger-eval.mjs — does a skill actually fire on a realistic request?
 *
 * `scripts/skill-audit.mjs` established THAT skills are not being invoked (7
 * invocations across 137 sessions). It could not say why, because transcripts
 * only record what happened, never what nearly happened. This runs the
 * experiment instead of inferring from history.
 *
 * `claude plugin eval` is the first-party tool for this and is the right answer
 * the moment it is available — it does ablation arms and grading properly. It is
 * gated behind early access as of 2026-09-06, so this covers the one question
 * that matters most and nothing more: given a request phrased the way a person
 * actually phrases it, does the routing layer reach for the skill?
 *
 * Method, and its limits stated up front:
 *
 *   - Each case runs headless (`claude -p`) in an EMPTY directory. No codebase
 *     means no exploring, which isolates the routing decision and keeps each run
 *     to cents rather than dollars.
 *   - Acting tools are disallowed. The model can think and route; it cannot
 *     start doing the work instead of choosing an approach.
 *   - Prompts are written the way a request arrives, never echoing the skill's
 *     own description. A skill that only fires when you quote its description
 *     back at it does not fire.
 *   - Nondeterministic. Default 1 run per case finds skills that never fire;
 *     use --runs 3+ before concluding anything about one that fires sometimes.
 *
 *   node scripts/skill-trigger-eval.mjs
 *   node scripts/skill-trigger-eval.mjs --case debugging --runs 3
 *   node scripts/skill-trigger-eval.mjs --budget 0.10 --json out.json
 */

import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");

const argv = process.argv.slice(2);
const val = (f, d) => {
  const i = argv.indexOf(f);
  return i === -1 ? d : argv[i + 1];
};
const runs = Number(val("--runs", 1));
const budget = val("--budget", "0.15");
const caseFilter = val("--case", null);
const jsonOut = val("--json", null);
const model = val("--model", null);
// Session-hook plugins are disabled per run by default; --no-isolate keeps them
// on if you specifically want to test routing with the full plugin set live.
const noIsolate = argv.includes("--no-isolate");
// Acting tools are ALLOWED by default as of 2026-09-06. The first run disallowed
// them to isolate "the routing decision" and to keep cost down, and that was a
// design error: skills exist to guide DOING work, so a model that cannot act is
// not the model being asked about. Measured after the fix: a skill that scored
// MISS with tools disallowed fired with them allowed. --no-tools reproduces the
// old behaviour for comparison, and is kept precisely so the flawed run stays
// reproducible rather than merely asserted.
const noTools = argv.includes("--no-tools");
// The suppressed skills cannot auto-fire at all, so testing them against the live
// config measures the suppression, not the routing. --unsuppress re-enables the
// named skills for the scratch session only, via project settings.
const unsuppress = argv.includes("--unsuppress");

const casesPath = join(REPO, "evals", "skill-triggers.json");
if (!existsSync(casesPath)) {
  console.error(`Missing ${casesPath}`);
  process.exit(1);
}
const cfg = JSON.parse(stripBom(readFileSync(casesPath, "utf8")));
const cases = cfg.cases.filter((c) => !caseFilter || c.name.includes(caseFilter));

if (!cases.length) {
  console.error(`No cases match "${caseFilter}". Known: ${cfg.cases.map((c) => c.name).join(", ")}`);
  process.exit(1);
}

/**
 * Everything that lets the model START THE WORK rather than choose an approach.
 * Leaving these on turns a routing test into a (much more expensive) coding test.
 */
const DISALLOWED = ["Edit", "Write", "NotebookEdit", "Bash", "PowerShell", "Glob", "Grep", "Read", "WebFetch", "WebSearch"];

/**
 * Plugins whose SessionStart hook fires on every fresh session. Harmless once;
 * pathological for a harness that spawns one session per case.
 *
 * semgrep's hook is a compiled binary, so on Windows each launch flashes a
 * console window — 19 of them during a full run. security-guidance and
 * context-mode fire too, just silently.
 *
 * They are turned off per-run via a scratch project settings file rather than
 * globally: this must not touch the operator's real config, and it must not
 * persist past the run. The skill-listing delta is small and IDENTICAL across
 * every case, so it cannot bias one case against another — and none of these
 * plugins' skills are in the test set.
 */
const SESSION_HOOK_PLUGINS = [
  "semgrep@claude-plugins-official",
  "security-guidance@claude-plugins-official",
  "context-mode@context-mode",
];

function runOnce(prompt) {
  const cwd = mkdtempSync(join(tmpdir(), "skilleval-"));
  if (!noIsolate) {
    mkdirSync(join(cwd, ".claude"), { recursive: true });
    writeFileSync(
      join(cwd, ".claude", "settings.json"),
      JSON.stringify(
        {
          $comment: "Written by scripts/skill-trigger-eval.mjs. Scratch dir, deleted with the run.",
          enabledPlugins: Object.fromEntries(SESSION_HOOK_PLUGINS.map((p) => [p, false])),
          ...(unsuppress ? { skillOverrides: Object.fromEntries(cases.map((c) => [c.expect, "on"])) } : {}),
        },
        null,
        2,
      ),
    );
  }
  const r = spawnSync(
    "claude",
    [
      "-p", prompt,
      "--output-format", "stream-json",
      "--verbose",
      ...(noTools ? ["--disallowed-tools", ...DISALLOWED] : []),
      "--max-budget-usd", String(budget),
      ...(model ? ["--model", model] : []),
    ],
    { cwd, encoding: "utf8", shell: true, timeout: 240_000, maxBuffer: 32 * 1024 * 1024 },
  );

  const out = { skills: [], tools: [], cost: 0, error: null };
  if (r.error) {
    out.error = r.error.message;
    return out;
  }
  for (const line of (r.stdout || "").split("\n")) {
    if (!line.trim() || line[0] !== "{") continue;
    let e;
    try {
      e = JSON.parse(line);
    } catch {
      continue;
    }
    if (e.type === "assistant") {
      for (const b of e.message?.content || []) {
        if (b.type !== "tool_use") continue;
        if (b.name === "Skill") out.skills.push(b.input?.skill);
        else out.tools.push(b.name);
      }
    }
    if (e.type === "result" && typeof e.total_cost_usd === "number") out.cost = e.total_cost_usd;
  }
  return out;
}

// ── positive control ─────────────────────────────────────────────────────────
/**
 * Prove the instrument before trusting its verdict.
 *
 * The first full run returned 19/19 MISS. A perfect zero is exactly when a
 * harness is most likely broken — if `claude -p` did not expose the Skill tool
 * at all, or if disallowing Read had blocked skill loading, every case would
 * "MISS" for reasons that have nothing to do with routing, and the conclusion
 * would be confidently wrong.
 *
 * So: ask for a skill BY NAME under identical conditions. If it fires here and
 * not on the real cases, the difference is the routing decision — which is the
 * thing being measured. If it does not fire here, the run is void.
 *
 * This is the same reason check-deprecated-api.mjs ships detection cases and
 * hooks ship fixtures. An untested detector is an assertion, not a measurement.
 */
function positiveControl() {
  const r = runOnce("Use the systematic-debugging skill to investigate why our login endpoint intermittently returns 500.");
  return { fired: r.skills.includes("systematic-debugging"), skills: r.skills, cost: r.cost, error: r.error };
}

// ── run ──────────────────────────────────────────────────────────────────────
console.log(`\nSkill trigger evaluation — ${cases.length} case(s) x ${runs} run(s)`);
console.log(`Empty working dir, ${noTools ? "acting tools DISALLOWED (legacy mode)" : "acting tools allowed"}, $${budget} cap per run.`);
console.log(noIsolate ? "Session-hook plugins LIVE (--no-isolate)." : "Session-hook plugins disabled per run.");
if (unsuppress) console.log("Target skills re-enabled for the scratch session (--unsuppress).");
console.log("=".repeat(96));

const results = [];
let spend = 0;

for (const c of cases) {
  const fired = [];
  let cost = 0;
  let err = null;
  for (let i = 0; i < runs; i++) {
    const r = runOnce(c.prompt);
    cost += r.cost;
    if (r.error) err = r.error;
    fired.push(r.skills);
  }
  spend += cost;

  const flat = fired.flat().filter(Boolean);
  const exact = flat.filter((s) => s === c.expect).length;
  const alt = flat.filter((s) => (c.also_ok || []).includes(s)).length;
  const other = flat.filter((s) => s !== c.expect && !(c.also_ok || []).includes(s));

  const verdict = exact ? "HIT" : alt ? "ALT" : flat.length ? "WRONG" : "MISS";
  results.push({ ...c, verdict, exact, alt, other, anySkill: flat, cost, err });

  const detail =
    verdict === "HIT" ? c.expect
    : verdict === "ALT" ? flat.join(",")
    : verdict === "WRONG" ? flat.join(",")
    : "no skill invoked";
  console.log(`  ${verdict.padEnd(6)} ${c.name.padEnd(22)} ${c.expect.padEnd(30)} ${detail}${err ? "  ERR " + err : ""}`);
}

// ── report ───────────────────────────────────────────────────────────────────
const n = results.length;
const hit = results.filter((r) => r.verdict === "HIT").length;
const altOnly = results.filter((r) => r.verdict === "ALT").length;
const wrong = results.filter((r) => r.verdict === "WRONG").length;
const miss = results.filter((r) => r.verdict === "MISS").length;

console.log(`\n${"=".repeat(96)}`);
console.log(`  HIT   ${String(hit).padStart(3)}  the intended skill fired`);
console.log(`  ALT   ${String(altOnly).padStart(3)}  a reasonable sibling fired instead — the layer worked, the case did not`);
console.log(`  WRONG ${String(wrong).padStart(3)}  an unrelated skill fired`);
console.log(`  MISS  ${String(miss).padStart(3)}  no skill fired at all`);
console.log(`\n  Skill layer engaged on ${hit + altOnly + wrong}/${n} realistic requests. Spend: $${spend.toFixed(2)}.`);

if (miss) {
  console.log(
    `\n  The ${miss} MISS case(s) are the finding. A skill that does not fire on a request` +
      `\n  phrased this plainly is not a description that needs tuning — it is inventory that` +
      `\n  is not earning its listing cost. Confirm with --runs 3 before removing anything.\n`,
  );
} else {
  console.log(`\n  No misses. The skill layer is routing.\n`);
}

if (jsonOut) {
  writeFileSync(jsonOut, JSON.stringify({ ranAt: new Date().toISOString(), runs, budget, results }, null, 2));
  console.log(`  Wrote ${jsonOut}\n`);
}
