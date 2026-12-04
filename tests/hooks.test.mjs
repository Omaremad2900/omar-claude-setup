#!/usr/bin/env node
/**
 * hooks.test.mjs — fixture tests for the enforcement layer.
 *
 * Rules and prompts are context, not controls. The only real guardrails are
 * hooks and permissions, which means a hook that silently stops working is a
 * security regression with no symptom. These fixtures make that loud.
 *
 * Anthropic's own SDLC guidance is to run the eval suite on any change to
 * CLAUDE.md, skills, or hooks, "since that configuration steers the agent and
 * deserves the regression testing that code gets". This is the deterministic
 * half of that.
 *
 *   node tests/hooks.test.mjs
 */

import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { existsSync } from "node:fs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Locate bash. On Windows it is frequently absent from the PowerShell PATH even
 * though Git Bash is installed, which makes every fixture exit 127 and report a
 * fake pass/fail. Resolve it explicitly rather than trusting PATH.
 */
function resolveBash() {
  // On Windows, `bash` on PATH is usually C:\Windows\System32\bash.exe — the WSL
  // launcher. It starts fine, so a naive probe passes, but it cannot resolve a
  // Windows-style path and every fixture exits 127. Prefer Git Bash explicitly.
  if (process.platform === "win32") {
    const candidates = [
      "C:\\Program Files\\Git\\bin\\bash.exe",
      "C:\\Program Files (x86)\\Git\\bin\\bash.exe",
      join(process.env.LOCALAPPDATA || "", "Programs", "Git", "bin", "bash.exe"),
      join(process.env.PROGRAMFILES || "", "Git", "bin", "bash.exe"),
    ];
    for (const c of candidates) if (existsSync(c)) return c;
  }
  const probe = spawnSync("bash", ["-c", "exit 0"], { encoding: "utf8" });
  return (probe.status ?? 1) === 0 ? "bash" : null;
}

const BASH = resolveBash();
if (!BASH) {
  console.error(
    "Cannot find bash. The hooks are shell scripts, so without it these guards\n" +
      "are untested — which is worse than not having them, because they look present.\n" +
      "Windows: install Git for Windows, or run this under WSL.",
  );
  process.exit(1);
}
const ZWSP = String.fromCharCode(0x200b);
const DROP = "DR" + "OP"; // split so this file does not trip the Bash guard

/** @type {{hook:string,name:string,input:object,expect:0|2,expectStderr?:RegExp}[]} */
const CASES = [
  // ── pre-write-integrity: hidden instruction characters ────────────────────
  {
    hook: "pre-write.mjs",
    name: "blocks zero-width character in CLAUDE.md",
    input: { tool_input: { file_path: "CLAUDE.md", content: `Normal${ZWSP}hidden` } },
    expect: 2,
    expectStderr: /Hidden Unicode/,
  },
  {
    hook: "pre-write.mjs",
    name: "allows ordinary markdown",
    input: { tool_input: { file_path: "CLAUDE.md", content: "# Title\n\nOrdinary prose." } },
    expect: 0,
  },

  // ── pre-write-integrity: destructive migrations ───────────────────────────
  {
    hook: "pre-write.mjs",
    name: "blocks irreversible migration",
    input: { tool_input: { file_path: "supabase/migrations/001.sql", content: `${DROP} TABLE users;` } },
    expect: 2,
    expectStderr: /Irreversible migration/,
  },
  {
    hook: "pre-write.mjs",
    name: "blocks UPDATE with no WHERE",
    input: { tool_input: { file_path: "db/migrations/002.sql", content: "UPDATE users SET role = 'admin';" } },
    expect: 2,
  },
  {
    hook: "pre-write.mjs",
    name: "allows additive migration",
    input: {
      tool_input: {
        file_path: "supabase/migrations/003.sql",
        content: "ALTER TABLE users ADD COLUMN IF NOT EXISTS role text;",
      },
    },
    expect: 0,
  },
  {
    hook: "pre-write.mjs",
    name: "allows DROP only in a TypeORM migration's down()",
    input: {
      tool_input: {
        file_path: "src/core/database/migrations/1700000000000-AddRole.ts",
        content:
          "export class AddRole1700000000000 {\n" +
          "  public async up(q) { await q.query(`ALTER TABLE users ADD COLUMN role text`); }\n" +
          `  public async down(q) { await q.query(\`ALTER TABLE users ${DROP} COLUMN role\`); }\n}\n`,
      },
    },
    expect: 0,
  },
  {
    hook: "pre-write.mjs",
    name: "blocks DROP in a TypeORM migration's up()",
    input: {
      tool_input: {
        file_path: "src/core/database/migrations/1700000000001-DropRole.ts",
        content:
          "export class DropRole1700000000001 {\n" +
          `  public async up(q) { await q.query(\`ALTER TABLE users ${DROP} COLUMN role\`); }\n` +
          "  public async down(q) { await q.query(`ALTER TABLE users ADD COLUMN role text`); }\n}\n",
      },
    },
    expect: 2,
    expectStderr: /Irreversible migration/,
  },
  {
    hook: "pre-write.mjs",
    name: "allows a down.sql migration",
    input: { tool_input: { file_path: "db/migrations/004_add_role.down.sql", content: `${DROP} TABLE roles;` } },
    expect: 0,
  },
  {
    hook: "pre-write.mjs",
    name: "allows prose about migrations (.md under a migration folder)",
    input: {
      tool_input: { file_path: "program/migration/plan.md", content: `Step 3: ${DROP} COLUMN legacy_id after backfill.` },
    },
    expect: 0,
  },

  // ── pre-write-integrity: test weakening warns but does not block ──────────
  {
    hook: "pre-write.mjs",
    name: "warns on skipped test without blocking",
    input: { tool_input: { file_path: "src/a.test.ts", content: 'it.skip("works", () => {})' } },
    expect: 0,
    expectStderr: /TEST INTEGRITY/,
  },
  {
    hook: "pre-write.mjs",
    name: "silent on a normal source file",
    input: { tool_input: { file_path: "src/index.ts", content: "export const x = 1;" } },
    expect: 0,
  },

  // ── pre-write-scan: secrets ───────────────────────────────────────────────
  {
    hook: "pre-write.mjs",
    name: "blocks a hardcoded AWS access key id",
    input: { tool_input: { file_path: "src/config.ts", content: "const k = 'AKIA" + "IOSFODNN7EXAMPLE';" } },
    expect: 2,
  },
  {
    hook: "pre-write.mjs",
    name: "allows an env-var reference",
    input: {
      tool_input: { file_path: "src/config.ts", content: "export const key = process.env.AWS_ACCESS_KEY_ID;" },
    },
    expect: 0,
  },

  // ── pre-tool-use: context-window protection only (safety lives in agent-flow's safety-guard) ──
  {
    hook: "pre-tool-use.mjs",
    name: "redirects an unbounded foreground npm test",
    input: { tool_input: { command: "npm test" } },
    expect: 2,
    expectStderr: /CONTEXT WINDOW PROTECTION/,
  },
  {
    hook: "pre-tool-use.mjs",
    name: "lets a background npm run check through",
    input: { tool_input: { command: "npm run check", run_in_background: true } },
    expect: 0,
  },
  {
    hook: "pre-tool-use.mjs",
    name: "does not refuse a commit message that names a SQL statement",
    input: { tool_input: { command: `git commit -m "docs: never ${DROP} TABLE by hand"` } },
    expect: 0,
  },
];

let pass = 0;
const failures = [];

for (const c of CASES) {
  const hookPath = join(ROOT, "hooks", c.hook);
  if (!existsSync(hookPath)) {
    failures.push(`${c.hook} :: MISSING HOOK FILE`);
    continue;
  }
  const isNode = hookPath.endsWith(".mjs");
  const r = spawnSync(isNode ? process.execPath : BASH, [hookPath], {
    input: JSON.stringify(c.input),
    encoding: "utf8",
    env: { ...process.env, CLAUDE_HOOK_NO_CHECKPOINT: "1" },
  });
  const code = r.status ?? 0;
  const stderr = r.stderr || "";

  const codeOk = code === c.expect;
  const stderrOk = !c.expectStderr || c.expectStderr.test(stderr);

  if (codeOk && stderrOk) {
    pass++;
    console.log(`  ok   ${c.name}`);
  } else {
    const why = !codeOk ? `exit ${code}, expected ${c.expect}` : `stderr did not match ${c.expectStderr}`;
    failures.push(`${c.name} :: ${why}`);
    console.log(`  FAIL ${c.name}  (${why})`);
  }
}

console.log(`\n${pass}/${CASES.length} enforcement fixtures passed`);
if (failures.length) {
  console.log("\nFailures:");
  for (const f of failures) console.log(`  - ${f}`);
  console.log(
    "\nA failing guard is a silent security regression: the hook still runs, still\n" +
      "exits 0, and nothing surfaces. Fix before merging.",
  );
  process.exit(1);
}
