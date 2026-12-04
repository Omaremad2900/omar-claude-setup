#!/usr/bin/env node
/** Report repository readiness without changing branches, files, or remotes. */

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

const ciMode = process.argv.includes("--ci");
const checks = [];

function runGit(args) {
  return spawnSync("git", args, { encoding: "utf8" });
}

function check(name, ok, detail, blocking = false) {
  checks.push({ name, ok, blocking });
  console.log(`  ${ok ? "PASS" : blocking ? "FAIL" : "WARN"}  ${name}: ${detail}`);
}

const rootResult = runGit(["rev-parse", "--show-toplevel"]);
if (rootResult.status !== 0) {
  console.error("doctor: current directory is not a git repository");
  process.exit(1);
}

const root = rootResult.stdout.trim();
const branch = runGit(["branch", "--show-current"]).stdout.trim() || "detached HEAD";
const status = runGit(["status", "--porcelain"]).stdout.trim();
const remote = runGit(["remote", "get-url", "origin"]);
const upstream = runGit(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);

console.log(`\nRepository health — ${root}\n${"=".repeat(78)}\n`);
check("Git repository", true, "repository detected");
check("Current branch", branch !== "main" && branch !== "master", `${branch}${branch === "main" || branch === "master" ? " (shared branch)" : ""}`);
check("Working tree", !status, status ? "uncommitted changes present" : "clean");
check("Origin remote", remote.status === 0, remote.status === 0 ? "configured" : "not configured");
check("Project guidance", existsSync("CLAUDE.md") || existsSync("AGENTS.md") || existsSync(".agents/AGENTS.md"), "CLAUDE.md, AGENTS.md, or .agents/AGENTS.md present");
const hasHandoff = existsSync("HANDOFF.md") || existsSync(".agent/HANDOFF.md");
check("Handoff state", hasHandoff, hasHandoff ? "HANDOFF.md present" : "no HANDOFF.md (optional)");

if (upstream.status === 0) {
  const counts = runGit(["rev-list", "--left-right", "--count", "HEAD...@{u}"]).stdout.trim().split(/\s+/).map(Number);
  const ahead = counts[0] || 0;
  const behind = counts[1] || 0;
  check("Upstream sync", behind === 0, `${ahead} ahead, ${behind} behind`);
} else {
  check("Upstream sync", false, "no upstream tracking branch");
}

const failures = checks.filter((item) => !item.ok && (item.blocking || ciMode));
console.log(`\n${failures.length ? `${failures.length} issue(s) found.` : "Repository is ready for work."}\n`);
if (failures.length) process.exit(1);