#!/usr/bin/env node
/**
 * sbom.mjs — software bill of materials for the platform's trusted components.
 *
 * Why this exists: "plugins and MCP servers are highly trusted components that
 * can execute arbitrary code with your user privileges" (rules/mcp-policy.md).
 * That is the definition of a supply chain, and until now we had no inventory
 * of it. A client asking "what third-party code runs inside your AI tooling"
 * had no answer.
 *
 * Scope is deliberately the trusted-execution surface, not "every npm package
 * on the machine": MCP servers from .mcp.json, installed Claude Code plugins,
 * and the marketplaces they came from. That is what actually executes here.
 *
 *   node scripts/sbom.mjs                    # human summary
 *   node scripts/sbom.mjs --json             # CycloneDX 1.6 to stdout
 *   node scripts/sbom.mjs --out sbom.json    # CycloneDX 1.6 to a file
 *   node scripts/sbom.mjs --pin              # write mcp-lock.json (see below)
 *   node scripts/sbom.mjs --offline          # skip registry lookups
 *
 * --pin resolves every `@latest` / unpinned MCP package to the exact version
 * the registry serves right now and records it in mcp-lock.json. It does NOT
 * modify .mcp.json. That separation is deliberate: EXC-001 keeps the maintainer
 * on @latest on purpose, while the lockfile gives the team a reproducible
 * reference and makes "which version broke it" answerable after the fact.
 */

import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { spawnSync } from "node:child_process";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..");
const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");

const argv = process.argv.slice(2);
const asJson = argv.includes("--json");
const doPin = argv.includes("--pin");
const offline = argv.includes("--offline");
const outIdx = argv.indexOf("--out");
const outPath = outIdx !== -1 ? argv[outIdx + 1] : null;

const readJsonSafe = (p) => {
  try {
    return JSON.parse(stripBom(readFileSync(p, "utf8")));
  } catch {
    return null;
  }
};

// ── MCP servers ──────────────────────────────────────────────────────────────
/**
 * A stdio server's identity is the npm package in its argv. Remote servers have
 * no package — their identity is the URL and the org behind it, which is a
 * different trust decision (you trust an operator, not a tarball).
 */
/**
 * Only an npx-launched server has an npm package. A server launched from a local
 * binary (our github-mcp-server) has no registry identity at all, and treating its
 * first argument as a package name is worse than reporting nothing: `stdio` is a
 * plausible package name, so CI would happily "verify" a package we never use
 * while the real binary went unaudited.
 */
function packageFromArgs(args = [], command = "") {
  const argv = args.map((a) => (typeof a === "string" ? a : ""));
  const launcher = command === "cmd" ? argv[1] : command; // `cmd /c npx …` on Windows
  if (!/(^|[\\/])npx(\.cmd)?$/i.test(launcher || "")) return null;

  const start = command === "cmd" ? 2 : 0;
  for (const a of argv.slice(start)) {
    if (!a || a === "-y" || a === "npx" || a.startsWith("--")) continue;
    // @scope/name[@version] or name[@version]
    const m = /^(@[a-z0-9-~][a-z0-9-._~]*\/)?([a-z0-9-~][a-z0-9-._~]*)(?:@(.+))?$/i.exec(a);
    if (m) return { name: `${m[1] || ""}${m[2]}`, range: m[3] || "latest" };
  }
  return null;
}

const mcp = readJsonSafe(join(CLAUDE_HOME, ".mcp.json")) || {};
const servers = [];
for (const [name, cfg] of Object.entries(mcp.mcpServers || {})) {
  if (name.startsWith("//")) continue;
  if (cfg.type === "http" || cfg.type === "sse") {
    servers.push({ name, kind: "remote", transport: cfg.type, url: cfg.url });
  } else {
    const pkg = packageFromArgs(cfg.args, cfg.command);
    // Three distinct trust stories, not two: an npm package (verify by version),
    // a local binary (verify by checksum at install time), and a remote endpoint
    // (verify the operator). Collapsing the middle one into "unresolved npm
    // package" is how a trusted binary disappears from its own inventory.
    servers.push(
      pkg
        ? { name, kind: "stdio", transport: "stdio", package: pkg.name, range: pkg.range }
        : { name, kind: "binary", transport: "stdio", binary: cfg.command, package: null, range: null },
    );
  }
}

// ── registry resolution ──────────────────────────────────────────────────────
/**
 * `npm view` rather than a raw fetch: it honours the user's registry config,
 * proxy, and auth, which a hand-rolled https call would silently ignore inside
 * a corporate network.
 */
function resolveVersion(pkg, range) {
  if (offline) return { version: null, note: "offline" };
  const spec = range && range !== "latest" ? `${pkg}@${range}` : `${pkg}@latest`;
  const r = spawnSync("npm", ["view", spec, "version", "--json"], { encoding: "utf8", shell: true, timeout: 30_000 });
  if ((r.status ?? 1) !== 0) return { version: null, note: "unresolved" };
  try {
    const v = JSON.parse(r.stdout.trim());
    return { version: Array.isArray(v) ? v[v.length - 1] : v, note: null };
  } catch {
    return { version: r.stdout.trim().replace(/"/g, "") || null, note: null };
  }
}

for (const s of servers) {
  if (s.kind !== "stdio" || !s.package) continue;
  const { version, note } = resolveVersion(s.package, s.range);
  s.resolved = version;
  s.note = note;
}

// ── plugins + marketplaces ───────────────────────────────────────────────────
const pluginsDir = join(CLAUDE_HOME, "plugins");
const installed = readJsonSafe(join(pluginsDir, "installed_plugins.json")) || {};
const marketplaces = readJsonSafe(join(pluginsDir, "known_marketplaces.json")) || {};

/**
 * installed_plugins.json v2: { plugins: { "name@marketplace": [ {version, gitCommitSha, …} ] } }
 * "Installed" and "enabled" are different facts. Installation puts code on disk;
 * settings.json `enabledPlugins` decides whether it loads. Both belong in an SBOM
 * — an installed-but-off plugin is still code sitting on the machine.
 */
const settings = readJsonSafe(join(CLAUDE_HOME, "settings.json")) || {};
const enabledMap = settings.enabledPlugins || {};

const plugins = [];
for (const [key, entries] of Object.entries(installed.plugins || installed || {})) {
  if (key === "version") continue;
  const rec = Array.isArray(entries) ? entries[0] : entries;
  if (!rec || typeof rec !== "object") continue;
  const [name, marketplace = null] = key.split("@");
  plugins.push({
    key,
    name,
    marketplace,
    version: rec.version || null,
    commit: rec.gitCommitSha || null,
    installedAt: rec.installedAt || null,
    scope: rec.scope || "user",
    enabled: enabledMap[key] === true,
  });
}
plugins.sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.key.localeCompare(b.key));

const marketplaceList = Object.entries(marketplaces).map(([name, v]) => {
  const src = v?.source || {};
  return {
    name,
    source: src.repo ? `github:${src.repo}` : src.url || src.source || null,
    lastUpdated: v?.lastUpdated || null,
  };
});

// ── CycloneDX 1.6 ────────────────────────────────────────────────────────────
const now = new Date().toISOString();
const purlNpm = (name, version) => `pkg:npm/${name.replace("@", "%40")}${version ? `@${version}` : ""}`;

const components = [
  ...servers
    .filter((s) => s.kind === "stdio" && s.package)
    .map((s) => ({
      type: "application",
      "bom-ref": `mcp-server:${s.name}`,
      name: s.package,
      version: s.resolved || s.range || "unknown",
      purl: purlNpm(s.package, s.resolved),
      scope: "required",
      properties: [
        { name: "claude:role", value: "mcp-server" },
        { name: "claude:serverName", value: s.name },
        { name: "claude:declaredRange", value: s.range || "unspecified" },
        { name: "claude:trust", value: "executes-arbitrary-code-as-user" },
      ],
    })),
  ...servers
    .filter((s) => s.kind === "binary")
    .map((s) => ({
      type: "application",
      "bom-ref": `mcp-binary:${s.name}`,
      name: s.binary,
      version: "local-install",
      scope: "required",
      properties: [
        { name: "claude:role", value: "mcp-server-local-binary" },
        { name: "claude:serverName", value: s.name },
        { name: "claude:provenance", value: "sha256-verified against the release manifest at install time" },
        { name: "claude:installer", value: "scripts/install-github-mcp.mjs" },
        { name: "claude:trust", value: "executes-arbitrary-code-as-user" },
      ],
    })),
  ...servers
    .filter((s) => s.kind === "remote")
    .map((s) => ({
      type: "service",
      "bom-ref": `mcp-remote:${s.name}`,
      name: s.name,
      version: "n/a",
      properties: [
        { name: "claude:role", value: "mcp-server-remote" },
        { name: "claude:endpoint", value: s.url || "" },
        { name: "claude:transport", value: s.transport },
        { name: "claude:trust", value: "operator-trust-not-artifact-trust" },
      ],
    })),
  ...plugins.map((p) => ({
    type: "application",
    "bom-ref": `plugin:${p.key}`,
    name: p.name,
    version: p.version || "unknown",
    scope: p.enabled ? "required" : "optional",
    ...(p.commit
      ? { pedigree: { commits: [{ uid: p.commit, url: marketplaceUrl(p.marketplace) }] } }
      : {}),
    properties: [
      { name: "claude:role", value: "plugin" },
      { name: "claude:marketplace", value: p.marketplace || "unknown" },
      { name: "claude:enabled", value: String(p.enabled) },
      { name: "claude:installedAt", value: p.installedAt || "unknown" },
      { name: "claude:trust", value: "executes-arbitrary-code-as-user" },
    ],
  })),
];

function marketplaceUrl(name) {
  const m = marketplaceList.find((x) => x.name === name);
  if (!m?.source) return "";
  return m.source.startsWith("github:") ? `https://github.com/${m.source.slice(7)}` : m.source;
}

const gitSha = (() => {
  const r = spawnSync("git", ["rev-parse", "HEAD"], { cwd: REPO, encoding: "utf8", shell: true });
  return (r.status ?? 1) === 0 ? r.stdout.trim() : null;
})();

const bom = {
  bomFormat: "CycloneDX",
  specVersion: "1.6",
  serialNumber: `urn:uuid:${crypto.randomUUID()}`,
  version: 1,
  metadata: {
    timestamp: now,
    tools: { components: [{ type: "application", name: "sbom.mjs", version: "1.0.0" }] },
    component: {
      type: "platform",
      "bom-ref": "ai-engineering-platform",
      name: "ai-engineering-platform",
      version: gitSha || "unversioned",
    },
    properties: [
      { name: "claude:scope", value: "trusted-execution-surface: MCP servers + plugins" },
      { name: "claude:notScope", value: "transitive npm deps of those packages" },
      ...marketplaceList.map((m) => ({ name: `claude:marketplace:${m.name}`, value: m.source || "unknown" })),
    ],
  },
  components,
};

// ── --apply-pins: turn the lock into actual pins ─────────────────────────────
/**
 * `--pin` records what @latest resolved to. This APPLIES those versions to
 * .mcp.json, which is what D13 asks for before team rollout.
 *
 * Kept as a separate, explicit flag rather than folded into --pin because the
 * two do very different things: recording is safe and reversible, pinning
 * changes what executes on every engineer's machine. EXC-001 deliberately keeps
 * the maintainer on @latest, so this must never happen as a side effect.
 */
if (argv.includes("--apply-pins")) {
  const lockPath = join(REPO, "mcp-lock.json");
  if (!existsSync(lockPath)) {
    console.error(`No mcp-lock.json. Run: node scripts/sbom.mjs --pin
`);
    process.exit(1);
  }
  const lock = readJsonSafe(lockPath);
  const mcpPath = join(CLAUDE_HOME, ".mcp.json");
  const raw = stripBom(readFileSync(mcpPath, "utf8"));
  const doc = JSON.parse(raw);

  const changes = [];
  for (const [name, entry] of Object.entries(lock.servers || {})) {
    const cfg = doc.mcpServers?.[name];
    if (!cfg?.args || !entry.resolved) continue;
    const i = cfg.args.findIndex((a) => typeof a === "string" && a.replace(/@[^@/]+$/, "") === entry.package);
    if (i === -1) continue;
    const pinned = `${entry.package}@${entry.resolved}`;
    if (cfg.args[i] === pinned) continue;
    changes.push({ name, from: cfg.args[i], to: pinned });
    cfg.args[i] = pinned;
  }

  const NL = String.fromCharCode(10);
  if (!changes.length) {
    console.log(["", "Already pinned to the lock - nothing to change.", ""].join(NL));
    process.exit(0);
  }
  console.log(["", `Pinning ${changes.length} server(s) in ${mcpPath}:`, ""].join(NL));
  for (const c of changes) console.log(`  ${c.name.padEnd(18)} ${c.from}  ->  ${c.to}`);

  if (argv.includes("--dry-run")) {
    console.log(["", "--dry-run: nothing written.", ""].join(NL));
    process.exit(0);
  }
  writeFileSync(mcpPath, JSON.stringify(doc, null, 2) + NL, "utf8");
  console.log(
    [
      "",
      "Written. This reverses EXC-001 for these servers.",
      "",
      "Pinning without a bump process is just delayed staleness -- you stop getting",
      "security fixes too. Pair this with a scheduled review:",
      "  node scripts/sbom.mjs --pin      re-resolve and diff the lock",
      "  node scripts/sbom.mjs --offline  see what is installed now",
      "",
      "Un-pin by restoring the bare package names in .mcp.json.",
      "",
    ].join(NL),
  );
  process.exit(0);
}

// ── outputs ──────────────────────────────────────────────────────────────────
if (doPin) {
  const lock = {
    $comment: [
      "Resolved versions of every MCP server package, recorded at the time shown.",
      "This does NOT change .mcp.json — EXC-001 keeps the maintainer on @latest deliberately.",
      "Its jobs are: (1) give the team a reproducible reference, (2) make 'which version",
      "broke it' answerable after the fact, (3) be the diff you review before pinning for real.",
      "Regenerate with: node scripts/sbom.mjs --pin",
    ],
    generatedAt: now,
    platformCommit: gitSha,
    servers: Object.fromEntries(
      servers
        .filter((s) => s.kind === "stdio" && s.package)
        .map((s) => [s.name, { package: s.package, declared: s.range, resolved: s.resolved || null }]),
    ),
    remote: Object.fromEntries(servers.filter((s) => s.kind === "remote").map((s) => [s.name, s.url])),
    // Local binaries have no registry version to pin, but leaving them out of the
    // lock would mean a trusted executable disappearing from its own inventory.
    // Record how it got here instead — that IS its provenance story.
    binaries: Object.fromEntries(
      servers
        .filter((s) => s.kind === "binary")
        .map((s) => [
          s.name,
          { command: s.binary, install: "node scripts/install-github-mcp.mjs", verification: "sha256 against the release manifest before unpack" },
        ]),
    ),
  };
  const lockPath = join(REPO, "mcp-lock.json");
  writeFileSync(lockPath, JSON.stringify(lock, null, 2) + "\n", "utf8");
  console.log(`Wrote ${lockPath}`);
}

if (outPath) {
  writeFileSync(outPath, JSON.stringify(bom, null, 2) + "\n", "utf8");
  console.log(`Wrote ${outPath} — ${components.length} components`);
} else if (asJson) {
  console.log(JSON.stringify(bom, null, 2));
}

if (!asJson && !outPath) {
  console.log(`\nTrusted-execution inventory — ${CLAUDE_HOME}`);
  console.log(`Platform commit: ${gitSha || "(not a git repo)"}`);
  console.log("=".repeat(92));

  console.log(`\nMCP servers (${servers.length})`);
  console.log("-".repeat(92));
  for (const s of servers) {
    if (s.kind === "remote") {
      console.log(`  remote  ${s.name.padEnd(18)} ${s.url}`);
    } else if (s.kind === "binary") {
      console.log(`  binary  ${s.name.padEnd(18)} ${String(s.binary).padEnd(28)} local install, checksum-verified`);
    } else {
      const v = s.resolved ? `resolved ${s.resolved}` : s.note === "offline" ? "(offline)" : "UNRESOLVED";
      console.log(`  stdio   ${s.name.padEnd(18)} ${String(s.package).padEnd(28)} declared ${String(s.range).padEnd(8)} ${v}`);
    }
  }

  const on = plugins.filter((p) => p.enabled);
  console.log(`\nPlugins — ${on.length} enabled, ${plugins.length - on.length} installed but off`);
  console.log(`(installed = code on disk; enabled = code that loads. Both are supply chain.)`);
  console.log("-".repeat(92));
  for (const p of plugins) {
    console.log(
      `  ${(p.enabled ? "ON " : "off").padEnd(4)} ${p.name.padEnd(26)} ${String(p.version || "-").padEnd(14)} ${p.marketplace || ""}`,
    );
  }

  console.log(`\nMarketplaces (${marketplaceList.length}) — the root of trust for every plugin above`);
  console.log("-".repeat(92));
  for (const m of marketplaceList) console.log(`  ${m.name.padEnd(28)} ${m.source || "unknown"}`);

  const unresolved = servers.filter((s) => s.kind === "stdio" && s.package && !s.resolved && s.note !== "offline");
  if (unresolved.length) {
    console.log(`\n${unresolved.length} package(s) did not resolve on the registry — verify they exist:`);
    for (const s of unresolved) console.log(`  ${s.package}`);
  }

  console.log(`\nCycloneDX 1.6:  node scripts/sbom.mjs --out sbom.json`);
  console.log(`Version lock:   node scripts/sbom.mjs --pin\n`);
}
