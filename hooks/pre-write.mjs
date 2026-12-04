#!/usr/bin/env node
// pre-write.mjs — one PreToolUse hook for Write/Edit/MultiEdit.
// Replaces pre-write-scan.sh + pre-write-integrity.sh + pre-write-checkpoint.sh (3 bash+node
// spawns per edit on Windows, plus a stash push/apply that rewrote the working tree and made
// VS Code's watchers, git and tsserver storm). Exit 0 = allow | Exit 2 = block (stderr -> Claude).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { homedir } from 'node:os';

let input;
try { input = JSON.parse(readFileSync(0, 'utf8')); } catch { process.exit(0); } // never block on our own bug

const ti = input.tool_input || {};
const filepath = ti.file_path || '';
const content = ti.content ?? ti.new_string ?? '';
const rel = filepath.replace(/\\/g, '/');
const name = rel.split('/').pop() || rel;

// ── 1. secret scan ───────────────────────────────────────────────────────────
const skipScan =
  !content || content.length < 20 ||
  /\.(env\.example|env\.sample|env\.template|test\.|spec\.|snap|mock\.)/.test(filepath) ||
  /\.(png|jpg|gif|pdf|zip|exe|bin|woff|ttf)$/.test(filepath) ||
  (/\.env(\.|$)/.test(filepath) && !filepath.includes('.env.'));

if (!skipScan) {
  const patterns = [
    [/sk-[a-zA-Z0-9]{32,}/, 'OpenAI API key (sk-...)'],
    [/AKIA[0-9A-Z]{16}/, 'AWS Access Key ID'],
    [/sk_live_[a-zA-Z0-9]{24,}/, 'Stripe live secret key'],
    [/rk_live_[a-zA-Z0-9]{24,}/, 'Stripe restricted key'],
    [/ghp_[a-zA-Z0-9]{36}/, 'GitHub Personal Access Token'],
    [/gho_[a-zA-Z0-9]{36}/, 'GitHub OAuth Token'],
    [/xoxb-[0-9]+-[a-zA-Z0-9-]+/, 'Slack Bot Token'],
    [/xoxp-[0-9]+-[a-zA-Z0-9-]+/, 'Slack User Token'],
    [/AIzaSy[a-zA-Z0-9_-]{33}/, 'Google API key'],
    [/-----BEGIN (RSA |EC )?PRIVATE KEY-----/, 'Private key'],
    [/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/, 'Supabase/JWT service role key'],
    [/Bearer [A-Za-z0-9\-_]{20,}/, 'Bearer token hardcoded in source'],
    [/(postgres|mysql|mongodb):\/\/[^:]+:[^@]+@/, 'Database URL with credentials'],
    [/[a-z]+_(live|prod|secret)_[A-Za-z0-9]{16,}/, 'Internal API key (live/prod/secret pattern)'],
  ];
  const found = patterns.filter(([re]) => re.test(content));
  if (found.length) {
    console.error(`\n🔴 SECRET SCAN BLOCKED — ${name}`);
    found.forEach(([, label]) => console.error('   ⚠ ' + label));
    console.error('\n   Fix: use process.env.YOUR_VAR_NAME instead of hardcoding.');
    console.error('   If this is intentional (test data, example), confirm override.\n');
    process.exit(2);
  }
}

// ── 2. integrity guard ───────────────────────────────────────────────────────
if (filepath) {
  const problems = [];
  let block = false;

  // Hidden instruction characters: zero-width/dir marks, bidi overrides, isolates, mid-file BOM,
  // soft hyphen. Built from escaped text so this file never contains the raw characters itself.
  const HIDDEN = new RegExp('[\\u200B-\\u200F\\u202A-\\u202E\\u2066-\\u2069\\u00AD]|(?!^)\\uFEFF');
  if (content && HIDDEN.test(content)) {
    const cp = 'U+' + content.match(HIDDEN)[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0');
    problems.push(`Hidden Unicode ${cp} — invisible in review. This is the`);
    problems.push('  Rules File Backdoor / CopyPasta vector. Strip it or paste as visible text.');
    block = true;
  }

  // destructive migrations — only the forward (up) direction. A reversible migration has to
  // carry DROP/TRUNCATE in its down(); blocking that blocked every TypeORM migration with a
  // rollback (21/25/29 Nov). Prose about migrations (.md/.txt) is not a migration (15 Sep fix,
  // lost in the .sh → .mjs port).
  const isProse = /\.(md|mdx|txt)$/i.test(rel);
  const isDownSql = /(^|[./_-])down\.sql$/i.test(rel);
  const isMigration =
    !isProse && !isDownSql &&
    (/(^|\/)(migrations?|prisma\/migrations|supabase\/migrations)\//i.test(rel) || /\.sql$/i.test(rel));
  const forward = isMigration && content ? forwardPart(content, ti.old_string, filepath) : '';
  if (forward) {
    const destructive = [
      [/\bDROP\s+TABLE\b/i, 'DROP TABLE'],
      [/\bDROP\s+DATABASE\b/i, 'DROP DATABASE'],
      [/\bDROP\s+SCHEMA\b/i, 'DROP SCHEMA'],
      [/\bDROP\s+COLUMN\b/i, 'DROP COLUMN'],
      [/\bTRUNCATE\b/i, 'TRUNCATE'],
      [/\bDELETE\s+FROM\s+\w+\s*;/i, 'DELETE FROM with no WHERE'],
      [/\bUPDATE\s+\w+\s+SET\b(?![\s\S]*\bWHERE\b)/i, 'UPDATE with no WHERE'],
    ].filter(([re]) => re.test(forward));
    if (destructive.length) {
      problems.push('Irreversible migration statement: ' + destructive.map((d) => d[1]).join(', '));
      problems.push('  Data loss is not recoverable by rollback. If deliberate: write the');
      problems.push('  down-migration first, confirm a backup, and apply it by hand — not via an agent.');
      block = true;
    }
  }

  // test weakening (warn only)
  const isTest = /(\.(test|spec)\.[jt]sx?|_test\.py|test_.*\.py)$|(^|\/)(tests?|__tests__)\//i.test(rel);
  if (isTest && content) {
    const weakening = [
      [/\.(skip|todo)\s*\(/, 'test skipped (.skip / .todo)'],
      [/\bxit\s*\(|\bxdescribe\s*\(/, 'test disabled (xit / xdescribe)'],
      [/@pytest\.mark\.(skip|xfail)/, 'pytest skip/xfail marker'],
      [/expect\s*\([^)]*\)\s*\.\s*toBe\s*\(\s*(true|1)\s*\)\s*;?\s*$/m, 'assertion reduced to a tautology'],
    ].filter(([re]) => re.test(content));
    if (weakening.length) {
      console.error(`\n⚠  TEST INTEGRITY — ${name}`);
      weakening.forEach((w) => console.error('   • ' + w[1]));
      console.error('\n   If you are FIXING code, do not also weaken its check. Write the failing test first,');
      console.error('   commit it, then fix.\n');
    }
  }

  if (block) {
    console.error(`\n🔴 INTEGRITY GUARD BLOCKED — ${name}`);
    problems.forEach((p) => console.error('   ' + p));
    console.error('');
    process.exit(2);
  }
}

/** [start, end) of the down() method/function body in a JS/TS migration, or null. */
function downSpan(src) {
  const m = /\bdown\s*(?:[:=]\s*(?:async\s*)?(?:function\s*)?)?\(/.exec(src);
  if (!m) return null;
  const open = src.indexOf('{', m.index);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return [m.index, i + 1];
  }
  return [m.index, src.length]; // unbalanced (partial content): the rest is still down()
}

/**
 * The part of a write that runs forward. Write: the content without its down() body.
 * Edit: '' when old_string sits inside the file's down() on disk, else new_string minus any
 * down() it contains.
 */
function forwardPart(text, oldString, path) {
  const strip = (s) => {
    const span = downSpan(s);
    return span ? s.slice(0, span[0]) + s.slice(span[1]) : s;
  };
  if (oldString && existsSync(path)) {
    try {
      const disk = readFileSync(path, 'utf8');
      const at = disk.indexOf(oldString);
      const span = downSpan(disk);
      if (at >= 0 && span && at >= span[0] && at < span[1]) return '';
    } catch { /* unreadable: fall through and check the text itself */ }
  }
  return strip(text);
}

// ── 3. checkpoint ────────────────────────────────────────────────────────────
// At most once an hour per repo. `git stash create` + `store` snapshots tracked changes WITHOUT
// touching the working tree (the old push --include-untracked + apply rewrote every changed file,
// which is what froze VS Code). Keeps the newest 5 claude-checkpoint stashes per repo.
// CLAUDE_HOOK_NO_CHECKPOINT=1 skips it (tests/hooks.test.mjs sets it so fixtures never stash).
if (process.env.CLAUDE_HOOK_NO_CHECKPOINT) process.exit(0);
try {
  const git = (args) => spawnSync('git', args, { encoding: 'utf8', timeout: 15000, windowsHide: true });
  const top = git(['rev-parse', '--show-toplevel']);
  if (top.status !== 0) process.exit(0);

  const marker = join(homedir(), '.claude', `.checkpoint-${basename(top.stdout.trim())}`);
  if (existsSync(marker)) {
    const last = Number(readFileSync(marker, 'utf8')) || 0;
    if (Date.now() / 1000 - last < 3600) process.exit(0);
  }
  if (git(['diff', '--quiet']).status === 0 && git(['diff', '--cached', '--quiet']).status === 0) process.exit(0);

  const label = `claude-checkpoint-${Math.floor(Date.now() / 1000)}`;
  const sha = git(['stash', 'create', label]).stdout.trim();
  if (sha && git(['stash', 'store', '-m', label, sha]).status === 0) {
    writeFileSync(marker, String(Math.floor(Date.now() / 1000)));
    writeFileSync(join(homedir(), '.claude', 'last-checkpoint.txt'), label + '\n');
    const mine = git(['stash', 'list', '--format=%gd\t%s']).stdout.split('\n')
      .filter((l) => l.includes('claude-checkpoint-')).map((l) => l.split('\t')[0]);
    for (const ref of mine.slice(5).reverse()) git(['stash', 'drop', ref]); // highest index first
    console.log(`[CHECKPOINT] ${label} saved (tracked changes; working tree untouched).`);
  }
} catch { /* never block a write on a checkpoint failure */ }
process.exit(0);
