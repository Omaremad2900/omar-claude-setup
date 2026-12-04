#!/usr/bin/env node
/**
 * check-deprecated-api.mjs — catch deprecated Claude API parameters in our own docs.
 *
 * Replaces a `grep -rnE 'budget_tokens|"output_format"'` CI step that could not
 * tell the difference between USING a deprecated parameter and WARNING about it.
 * Both CLAUDE.md and agents/ai-engineer.md tell you never to write
 * `budget_tokens` — and the grep failed the build for saying so.
 *
 * That is not a harmless false positive. A gate that fires on correct content
 * trains people to ignore it, and an ignored gate is worse than no gate: it
 * still costs a red build, but it no longer buys attention. The fix is to make
 * the check mean what it claims to mean.
 *
 * The distinction is an ASSIGNMENT. Real usage always binds a value:
 *
 *     "budget_tokens": 1024          <- usage, fail
 *     budget_tokens=1024             <- usage, fail
 *     thinking: { budget_tokens: 2048 }  <- usage, fail
 *     `budget_tokens` is rejected    <- prose, pass
 *     never write budget_tokens      <- prose, pass
 *
 * Escape hatch: put `deprecated-api-ok` on the line. Use it only for a
 * deliberate counter-example that shows the wrong way on purpose.
 *
 *   node scripts/check-deprecated-api.mjs
 *   node scripts/check-deprecated-api.mjs --ci     # exit 1 on any finding
 *   node scripts/check-deprecated-api.mjs --test   # prove both directions
 */

import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath } from "node:url";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const argv = new Set(process.argv.slice(2));
const ciMode = argv.has("--ci");
const testMode = argv.has("--test");

/** Directories that are ours. Plugin cache and sessions are not our content. */
const SCAN_DIRS = ["agents", "rules", "commands", "skills", "templates", "references", "tasks"];
const SCAN_FILES = ["CLAUDE.md", "README.md"];
const SCAN_EXT = /\.(md|json|ya?ml|mjs|js|ts|py)$/;

/**
 * `value` is the second half of an assignment: a number, a quote, an opening
 * brace, or a template/variable sigil. Requiring it is what separates usage
 * from prose.
 */
const VALUE = String.raw`[\d"'\{\[\$]`;
const assigned = (name) => new RegExp(String.raw`["']?\b${name}\b["']?\s*[:=]\s*${VALUE}`);

const DEPRECATED = [
  {
    name: "budget_tokens",
    re: assigned("budget_tokens"),
    why: "rejected on current models — extended thinking is configured differently. Resolve the current shape via the claude-api skill.",
  },
  {
    name: "output_format",
    re: assigned("output_format"),
    why: "renamed — the current field is output_config.format. Resolve via the claude-api skill.",
  },
  {
    name: "max_tokens_to_sample",
    re: assigned("max_tokens_to_sample"),
    why: "legacy Text Completions parameter; the Messages API uses max_tokens.",
  },
];

/**
 * Superseded model generations. Unlike the parameters above, a bare model ID in
 * a doc is usually a problem even without an assignment — stale IDs silently
 * degrade quality and cost, and documentation that names one is documentation
 * that is wrong. So these match on sight, and the escape hatch carries the
 * weight for the legitimate case ("never point new work at <old id>").
 *
 * Current tier lives in the claude-api skill. This list is only the graveyard.
 */
const STALE_MODELS = [
  { re: /\bclaude-(opus|sonnet)-4-\d/, label: "Claude 4 generation" },
  { re: /\bclaude-3-\d/, label: "Claude 3 generation" },
  { re: /\bclaude-(opus|sonnet)-5(?![-\d])/, label: "Claude 5.0 generation (superseded by 5.5)" },
  { re: /\bclaude-haiku-4-5\b/, label: "Haiku 4.5 (superseded by Haiku 5.5)" },
  { re: /\bclaude-2(\.\d)?\b/, label: "Claude 2" },
];

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (SCAN_EXT.test(e.name)) out.push(p);
  }
  return out;
}

function scan() {
  const files = [];
  for (const d of SCAN_DIRS) files.push(...walk(join(ROOT, d)));
  for (const f of SCAN_FILES) {
    const p = join(ROOT, f);
    if (existsSync(p) && statSync(p).isFile()) files.push(p);
  }

  const findings = [];
  for (const file of files) {
    let text;
    try {
      text = stripBom(readFileSync(file, "utf8"));
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.includes("deprecated-api-ok")) continue;
      for (const d of DEPRECATED) {
        if (d.re.test(line)) {
          findings.push({
            file: relative(ROOT, file).replace(/\\/g, "/"),
            line: i + 1,
            param: d.name,
            why: d.why,
            text: line.trim().slice(0, 120),
          });
        }
      }
      for (const m of STALE_MODELS) {
        const hit = m.re.exec(line);
        if (hit) {
          findings.push({
            file: relative(ROOT, file).replace(/\\/g, "/"),
            line: i + 1,
            param: hit[0],
            why: `${m.label} — superseded. Resolve the current tier via the claude-api skill, never from memory.`,
            text: line.trim().slice(0, 120),
          });
        }
      }
    }
  }
  return { files: files.length, findings };
}

// ── self-test: prove the check means what it claims ──────────────────────────
if (testMode) {
  const cases = [
    // [line, shouldFlag, description]
    ['"budget_tokens": 1024', true, "JSON key with value"],
    ["budget_tokens=2048", true, "Python kwarg"],
    ["thinking: { budget_tokens: 4096 }", true, "nested object"],
    ['  "output_format": "json",', true, "quoted JSON key"],
    ["max_tokens_to_sample=100", true, "legacy completions param"],
    ["`budget_tokens`, assistant prefill, and `output_format` are deprecated", false, "prose warning (the false positive)"],
    ["never write a model string, or budget_tokens, from memory", false, "prose mention"],
    ["- **The `claude-api` skill** — `budget_tokens` is rejected", false, "backticked mention"],
    ['"budget_tokens": 1024   deprecated-api-ok', false, "explicit escape hatch"],
    ["output_format of the report is markdown", false, "English sentence using the words"],
    ["model: claude-opus-4-1", true, "superseded Claude 4 model ID"],
    ["claude-3-5-sonnet-20241022", true, "superseded Claude 3 model ID"],
    ["model: claude-opus-5-5", false, "current tier"],
    ["model: claude-haiku-5-5", false, "current tier, Haiku"],
    ["model: opus", false, "alias"],
    ["model: claude-opus-5", true, "superseded Opus 5.0"],
    ["model: claude-haiku-4-5", true, "superseded Haiku 4.5"],
    ["never point new work at claude-3-5-sonnet   deprecated-api-ok", false, "graveyard reference with escape hatch"],
  ];

  let pass = 0;
  let fail = 0;
  for (const [line, shouldFlag, desc] of cases) {
    if (line.includes("deprecated-api-ok")) {
      const ok = !shouldFlag;
      console.log(`  ${ok ? "ok  " : "FAIL"} ${desc}`);
      ok ? pass++ : fail++;
      continue;
    }
    const flagged = DEPRECATED.some((d) => d.re.test(line)) || STALE_MODELS.some((m) => m.re.test(line));
    const ok = flagged === shouldFlag;
    console.log(`  ${ok ? "ok  " : "FAIL"} ${desc}${ok ? "" : `  (expected ${shouldFlag ? "flag" : "pass"}, got ${flagged ? "flag" : "pass"})`}`);
    ok ? pass++ : fail++;
  }
  console.log(`\n${pass}/${pass + fail} detection cases passed\n`);
  process.exit(fail ? 1 : 0);
}

// ── report ───────────────────────────────────────────────────────────────────
const { files, findings } = scan();

if (!findings.length) {
  console.log(`\nNo deprecated Claude API parameters in use. ${files} file(s) scanned.`);
  console.log(`(Prose that WARNS about these parameters is correct content and is not flagged.)\n`);
} else {
  console.log(`\nDeprecated Claude API parameters in use — ${findings.length} finding(s)\n${"=".repeat(92)}`);
  for (const f of findings) {
    console.log(`\n  ${f.file}:${f.line}  ${f.param}`);
    console.log(`    ${f.text}`);
    console.log(`    ${f.why}`);
  }
  console.log(
    `\nIf a line is a deliberate counter-example showing the wrong way, append` +
      `\n\`deprecated-api-ok\` to it. Do not use that to silence a real one.\n`,
  );
}

if (ciMode && findings.length) process.exit(1);
