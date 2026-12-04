#!/usr/bin/env node
/**
 * Create an isolated feature worktree with a validated branch name.
 *
 *   node ~/.claude/scripts/worktree.mjs <branch> [base-ref]     e.g. feat/add-login origin/main
 *
 * Dependencies: run `npm ci --prefer-offline --no-audit --no-fund` in the new worktree (the
 * --prefer-offline install reuses npm's cache). Do NOT link or junction the main checkout's
 * node_modules into a worktree: on Windows `git worktree remove --force` follows the junction
 * and empties the main checkout's node_modules (happened 2026-10-21).
 */

import { mkdirSync } from "node:fs";
import { relative, resolve } from "node:path";
import { spawnSync } from "node:child_process";

const [branch, baseRef] = process.argv.slice(2);
// Uppercase and dots are allowed so card-tagged names such as feat/CU-abc1234-flow-v1.8.5 pass.
const branchPattern = /^(feat|fix|chore|refactor|hotfix|ci|test|docs|perf)\/[A-Za-z0-9]+(?:[-.][A-Za-z0-9]+)*$/;

function fail(message) {
  console.error(`worktree: ${message}`);
  process.exit(1);
}

if (!branch || !branchPattern.test(branch)) {
  fail("use a branch like feat/add-login or fix/session-state");
}

const rootResult = spawnSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" });
if (rootResult.status !== 0) fail("run this command inside a git repository");

const root = rootResult.stdout.trim();
const worktreePath = resolve(root, ".worktrees", ...branch.split("/"));
mkdirSync(resolve(root, ".worktrees"), { recursive: true });

const addArgs = ["worktree", "add", worktreePath, "-b", branch, ...(baseRef ? [baseRef] : [])];
const result = spawnSync("git", addArgs, { cwd: root, encoding: "utf8", stdio: "inherit" });
if (result.status !== 0) process.exit(result.status ?? 1);

console.log(`\nWorktree ready: ${relative(process.cwd(), worktreePath)}`);
console.log(`Install deps: npm ci --prefer-offline --no-audit --no-fund`);
console.log(`Start the agent there: cd ${relative(process.cwd(), worktreePath)}`);
