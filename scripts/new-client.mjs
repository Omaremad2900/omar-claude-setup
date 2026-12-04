#!/usr/bin/env node
/**
 * new-client.mjs — scaffold an isolated workspace for one agency client.
 *
 * The problem this solves: agency work means several clients' code on one
 * machine, under one Claude subscription. Without a boundary, a session opened
 * on client A can read client B's source, and an MCP server configured globally
 * points at whichever project's credentials were set last. That is a
 * confidentiality problem before it is a technical one — most client contracts
 * forbid exactly this.
 *
 * What isolation actually consists of here, in descending order of strength:
 *
 *   1. permissions.deny on sibling client paths     — deterministic, enforced
 *   2. blockReadsOutsideWorkingDirectories          — deterministic, global
 *   3. project-scoped .mcp.json with that client's  — no global credential
 *      credentials only                               ever points at a client
 *   4. a CLAUDE.md stating the boundary             — advisory, for the model
 *
 * Only 1–3 are controls. 4 is context, and is included because the model
 * behaving predictably inside a boundary is still worth having.
 *
 *   node scripts/new-client.mjs acme --root ~/clients
 *   node scripts/new-client.mjs acme --root ~/clients --profiles backend ai
 *   node scripts/new-client.mjs acme --root ~/clients --dry-run
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname, resolve, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const stripBom = (s) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);
const HERE = dirname(fileURLToPath(import.meta.url));

const argv = process.argv.slice(2);
const flagValue = (name) => {
  const i = argv.indexOf(name);
  return i === -1 ? null : argv[i + 1];
};
const flagList = (name) => {
  const i = argv.indexOf(name);
  if (i === -1) return [];
  const out = [];
  for (let j = i + 1; j < argv.length && !argv[j].startsWith("--"); j++) out.push(argv[j]);
  return out;
};

const dryRun = argv.includes("--dry-run");
const rootArg = flagValue("--root");
const profiles = flagList("--profiles");
const name = argv.find((a) => !a.startsWith("--") && a !== rootArg && !profiles.includes(a));

if (!name || !rootArg) {
  console.error(
    [
      "Usage: node scripts/new-client.mjs <client-name> --root <clients-dir> [--profiles ...] [--dry-run]",
      "",
      "  <client-name>   short slug, e.g. acme",
      "  --root          the directory that holds ALL clients, e.g. ~/clients",
      "                  Siblings under it become explicit deny rules.",
      "  --profiles      capability profiles for this client's stack",
      "  --dry-run       print what would be written, change nothing",
    ].join("\n"),
  );
  process.exit(1);
}

const slug = name.toLowerCase().replace(/[^a-z0-9-]/g, "-");
const root = resolve(rootArg.replace(/^~/, process.env.HOME || process.env.USERPROFILE || "~"));
const clientDir = join(root, slug);

if (!existsSync(root)) {
  console.error(`Clients root does not exist: ${root}\nCreate it first — this script will not invent a directory tree above the client.`);
  process.exit(1);
}

/**
 * Every OTHER directory under the clients root becomes an explicit deny.
 * blockReadsOutsideWorkingDirectories already covers the common case; these
 * rules are the belt to its braces, and they survive someone adding a sibling
 * directory to `additionalDirectories` later without thinking about it.
 */
const siblings = readdirSync(root, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name !== slug && !e.name.startsWith("."))
  .map((e) => e.name);

const denySiblings = siblings.flatMap((s) => [
  `Read(${join(root, s).replace(/\\/g, "/")}/**)`,
  `Edit(${join(root, s).replace(/\\/g, "/")}/**)`,
]);

const settings = {
  $comment: [
    `Isolation boundary for client "${slug}".`,
    "",
    "The deny list below names every sibling client directory that existed when this",
    "was generated. Re-run new-client.mjs (or add the rule by hand) when a new client",
    "is onboarded — a sibling added later is NOT covered retroactively.",
    "",
    "Regenerate: node scripts/new-client.mjs " + slug + " --root " + root,
  ],
  permissions: {
    deny: [
      ...denySiblings,
      "Read(**/.env*)",
      "Read(**/*credentials*)",
      "Read(**/*.pem)",
      "Read(**/*.key)",
    ],
    ask: [
      "Bash(git push:*)",
      "Bash(npm publish:*)",
      "Bash(vercel deploy:*)",
      "Bash(supabase db push:*)",
    ],
    additionalDirectories: [],
  },
  enabledPlugins: {},
};

const mcpTemplate = {
  "//": [
    `Project-scope MCP servers for client "${slug}".`,
    "",
    "Every credential here is THIS CLIENT'S and belongs nowhere else. Never promote",
    "one of these to ~/.claude/.mcp.json — a global server pointed at a client is the",
    "exact confidentiality failure this directory layout exists to prevent.",
    "",
    "Fill in the placeholders and delete the servers this client does not use.",
    "Policy and scoping rules: rules/mcp-policy.md",
  ],
  mcpServers: {
    supabase: {
      "//": "read_only and features= are mandatory. Unscoped, this exposes account-level project and branch tools against prod.",
      type: "http",
      url: "https://mcp.supabase.com/mcp?project_ref=PROJECT_REF&read_only=true&features=database,docs",
    },
    sentry: {
      "//": "Scope to this client's org/project. observability.md assumes this server exists.",
      type: "http",
      url: "https://mcp.sentry.dev/ORG/PROJECT",
    },
  },
};

const clientClaudeMd = `# ${slug} — client workspace

Client-confidential. This directory is an isolation boundary, not just a folder.

## Boundary

- Sibling client directories under \`${root.replace(/\\/g, "/")}\` are denied in \`.claude/settings.json\`.
- MCP servers for this client live in \`.mcp.json\` **here**, never in \`~/.claude/.mcp.json\`.
- Nothing from this repo — code, schema, logs, client names — goes into a commit,
  issue, or prompt outside it.

## Stack

${profiles.length ? profiles.map((p) => `- \`${p}\` profile enabled`).join("\n") : "- Run `node scripts/apply-profile.mjs <profile...> --project .` to opt into a stack."}

## Platform

The shared standards, rules, and commands come from the global platform. See its
\`README.md\`. Nothing in this file overrides a security rule there — it narrows.
`;

const gitignore = `# Client credentials — never committed
.env
.env.*
*.pem
*.key
.claude/settings.local.json
.mcp.local.json
`;

// ── write ────────────────────────────────────────────────────────────────────
const files = [
  [join(clientDir, ".claude", "settings.json"), JSON.stringify(settings, null, 2) + "\n"],
  [join(clientDir, ".mcp.json"), JSON.stringify(mcpTemplate, null, 2) + "\n"],
  [join(clientDir, "CLAUDE.md"), clientClaudeMd],
  [join(clientDir, ".gitignore"), gitignore],
];

console.log(`\nClient workspace: ${clientDir}`);
console.log(`Siblings denied : ${siblings.length ? siblings.join(", ") : "(none yet)"}`);
console.log(`Profiles        : ${profiles.length ? profiles.join(", ") : "(none — add later)"}\n`);

for (const [path, content] of files) {
  const exists = existsSync(path);
  console.log(`  ${exists ? "SKIP (exists)" : dryRun ? "would write  " : "write        "} ${path}`);
  if (dryRun || exists) continue;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
}

if (dryRun) {
  console.log("\n--dry-run: nothing written.\n");
  process.exit(0);
}

if (profiles.length) {
  console.log("\nApplying capability profiles…");
  const r = spawnSync(process.execPath, [join(HERE, "apply-profile.mjs"), ...profiles, "--project", clientDir], {
    encoding: "utf8",
  });
  process.stdout.write(r.stdout || "");
}

console.log(
  [
    "",
    "Next:",
    "  1. Fill the placeholders in .mcp.json (PROJECT_REF, ORG/PROJECT) — or delete the servers you don't use.",
    "  2. Open the directory in Claude Code and accept the folder-trust prompt.",
    "  3. When you onboard the NEXT client, re-run this for each existing client so the",
    "     new sibling appears in their deny lists. Isolation is not retroactive.",
    "",
    "What this does NOT do: it is a read boundary, not a sandbox. A model that writes",
    "and runs a script can still reach the filesystem on native Windows. For client work",
    "that genuinely cannot leak, run inside templates/devcontainer/.",
    "",
  ].join("\n"),
);
