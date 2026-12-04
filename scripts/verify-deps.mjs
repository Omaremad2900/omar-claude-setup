#!/usr/bin/env node
/**
 * verify-deps.mjs — check that every declared dependency actually exists.
 *
 * Guards against "slopsquatting": an agent confidently importing a package that
 * does not exist, which an attacker then registers. This is not hypothetical and
 * it is not a per-model quirk — a 2026 study of five frontier models found 127
 * package names invented *identically by all five*, and after disclosure 53 were
 * still registrable. Convergent hallucination makes the target predictable.
 *
 * Run it against a project, not this repo:
 *   node scripts/verify-deps.mjs --project ~/dev/my-app
 *   node scripts/verify-deps.mjs                  # current directory
 *   node scripts/verify-deps.mjs --json
 *
 * Exit 1 if any declared package cannot be found on its registry.
 *
 * Supports package.json (npm), requirements.txt and pyproject.toml (PyPI).
 * Workspace protocols, git/file/URL specs, and local paths are skipped — they
 * are not registry lookups.
 */

import { readFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Windows tooling (PowerShell Set-Content -Encoding utf8, some editors) writes a
 * UTF-8 BOM. JSON.parse rejects it outright, and markdown frontmatter is only
 * recognised when `---` is the very first character - so a BOM silently disables
 * both. Strip it on every read rather than trusting the writer.
 */
const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const pi = argv.indexOf("--project");
const ROOT = resolve(pi !== -1 && argv[pi + 1] ? argv[pi + 1] : process.cwd());

const SKIP_SPEC = /^(workspace:|link:|file:|git\+|git:|https?:|npm:@?[^/]+\/|portal:)/;

/** @returns {{name:string, ecosystem:'npm'|'pypi', source:string}[]} */
function collect() {
  const out = [];

  const pkgPath = join(ROOT, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(stripBom(readFileSync(pkgPath, "utf8")));
      for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
        for (const [name, spec] of Object.entries(pkg[field] || {})) {
          if (typeof spec === "string" && SKIP_SPEC.test(spec)) continue;
          out.push({ name, ecosystem: "npm", source: `package.json:${field}` });
        }
      }
    } catch {
      console.error("package.json is not valid JSON — skipping npm check");
    }
  }

  const reqPath = join(ROOT, "requirements.txt");
  if (existsSync(reqPath)) {
    for (const raw of stripBom(readFileSync(reqPath, "utf8")).split(/\r?\n/)) {
      const line = raw.split("#")[0].trim();
      if (!line || line.startsWith("-")) continue; // -r, -e, --index-url
      if (/^[a-z]+:\/\//i.test(line) || line.includes("@ ")) continue; // URL / direct ref
      const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(line);
      if (m) out.push({ name: m[1], ecosystem: "pypi", source: "requirements.txt" });
    }
  }

  const pyPath = join(ROOT, "pyproject.toml");
  if (existsSync(pyPath)) {
    const text = stripBom(readFileSync(pyPath, "utf8"));
    // Deliberately shallow: grab the dependencies array without a TOML parser.
    const block = /(?:^|\n)dependencies\s*=\s*\[([^\]]*)\]/.exec(text);
    if (block) {
      for (const q of block[1].match(/["']([^"']+)["']/g) || []) {
        const spec = q.slice(1, -1).trim();
        if (!spec || spec.includes("@")) continue;
        const m = /^([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(spec);
        if (m) out.push({ name: m[1], ecosystem: "pypi", source: "pyproject.toml" });
      }
    }
  }

  // Dedupe on ecosystem+name
  const seen = new Set();
  return out.filter((d) => {
    const k = `${d.ecosystem}:${d.name.toLowerCase()}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function exists(dep) {
  const url =
    dep.ecosystem === "npm"
      ? `https://registry.npmjs.org/${dep.name.split("/").map(encodeURIComponent).join("/")}`
      : `https://pypi.org/pypi/${encodeURIComponent(dep.name)}/json`;
  try {
    const res = await fetch(url, { method: "GET", headers: { accept: "application/json" } });
    if (res.status === 404) return { ok: false, reason: "not found on registry" };
    if (!res.ok) return { ok: true, reason: `registry returned ${res.status} — treated as inconclusive` };
    return { ok: true };
  } catch (e) {
    return { ok: true, reason: `network error (${e.message}) — treated as inconclusive` };
  }
}

const deps = collect();
if (!deps.length) {
  console.log(`No dependency manifest found in ${ROOT} — nothing to verify.`);
  process.exit(0);
}

const missing = [];
const inconclusive = [];

// Modest concurrency: enough to be quick, gentle enough not to get rate-limited.
const QUEUE = [...deps];
async function worker() {
  while (QUEUE.length) {
    const dep = QUEUE.shift();
    const r = await exists(dep);
    if (!r.ok) missing.push({ ...dep, reason: r.reason });
    else if (r.reason) inconclusive.push({ ...dep, reason: r.reason });
  }
}
await Promise.all(Array.from({ length: Math.min(8, deps.length) }, worker));

if (asJson) {
  console.log(JSON.stringify({ root: ROOT, checked: deps.length, missing, inconclusive }, null, 2));
} else {
  console.log(`\nDependency verification — ${ROOT}`);
  console.log(`${deps.length} unique packages checked (npm + PyPI)\n`);
  if (missing.length) {
    console.log(`NOT FOUND ON REGISTRY (${missing.length}):`);
    for (const m of missing) console.log(`  ${m.ecosystem.padEnd(5)} ${m.name}   [${m.source}]`);
    console.log(
      `\nA declared package that does not exist is either a typo or a hallucinated\n` +
        `import. Both are exploitable: an attacker who registers the name gets code\n` +
        `execution on every install. Verify the real package name before proceeding.`,
    );
  }
  if (inconclusive.length) {
    console.log(`\nInconclusive (${inconclusive.length}) — could not confirm, not treated as failures:`);
    for (const i of inconclusive.slice(0, 10)) console.log(`  ${i.name}: ${i.reason}`);
  }
  if (!missing.length) console.log("All declared packages resolve on their registry.");
  console.log("");
}

process.exit(missing.length ? 1 : 0);
