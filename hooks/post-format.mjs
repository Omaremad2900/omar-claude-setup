#!/usr/bin/env node
// post-format.mjs — run the repo's own prettier on a just-written file.
// Replaces post-format.sh (bash + node spawn per edit). Skips silently when prettier isn't local.
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';

let file = '';
try { file = JSON.parse(readFileSync(0, 'utf8')).tool_input?.file_path || ''; } catch { process.exit(0); }
const p = file.replace(/\\/g, '/');
if (!p || /(node_modules|\.next|dist|\.git|\.husky)/.test(p)) process.exit(0);
if (!/\.(ts|tsx|js|jsx|mts|cts|json|css|scss|md|html|yaml|yml)$/.test(p)) process.exit(0);

let dir = dirname(file);
for (let prev = ''; dir !== prev; prev = dir, dir = dirname(dir)) {
  const bin = join(dir, 'node_modules', 'prettier', 'bin', 'prettier.cjs');
  if (existsSync(bin)) {
    spawnSync(process.execPath, [bin, '--write', file], { stdio: 'ignore', timeout: 20000, windowsHide: true });
    break;
  }
}
process.exit(0);
