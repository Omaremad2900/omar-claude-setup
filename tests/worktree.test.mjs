// Branch-name validation of scripts/worktree.mjs. Runs outside any git repo, so a name that passes the pattern stops
// at the "inside a git repository" check and nothing is ever created.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'worktree.mjs');
const outside = mkdtempSync(join(tmpdir(), 'wt-name-'));
test.after(() => rmSync(outside, { recursive: true, force: true }));

function run(branch) {
  const r = spawnSync(process.execPath, [SCRIPT, branch], { cwd: outside, encoding: 'utf8', env: { ...process.env, GIT_CEILING_DIRECTORIES: outside } });
  return r.stderr;
}

for (const name of ['feat/add-login', 'fix/session-state', 'feat/CU-abc1234-flow-v1.8.5', 'chore/Bump-Deps']) {
  test(`worktree: accepts ${name}`, () => assert.match(run(name), /inside a git repository/));
}

for (const name of ['add-login', 'feature/x', 'feat/', 'feat/a--b', 'feat/a/b', 'feat/-x', 'feat/x.', 'feat/a b', 'feat/../x']) {
  test(`worktree: refuses ${JSON.stringify(name)}`, () => assert.match(run(name), /use a branch like/));
}
