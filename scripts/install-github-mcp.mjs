#!/usr/bin/env node
/**
 * install-github-mcp.mjs — install GitHub's official MCP server binary.
 *
 * Why a script rather than a line in the README: the remote GitHub MCP endpoint
 * (https://api.githubcopilot.com/mcp/) cannot be used. Claude Code attempts OAuth
 * Dynamic Client Registration and GitHub's auth server does not support it, which
 * surfaces as "Incompatible auth server: does not support dynamic client
 * registration". DCR is also deprecated in MCP spec 2026-07-28 in favour of CIMD,
 * so waiting for the remote path to work is betting on a deprecated mechanism.
 *
 * The local stdio binary sidesteps OAuth entirely: it authenticates with a PAT
 * from the environment. Nothing about the token touches this repo.
 *
 * Every download is checksum-verified against the release's own manifest before
 * it is installed. A supply-chain inventory (scripts/sbom.mjs) is worth little if
 * the binaries in it arrive unverified.
 *
 *   node scripts/install-github-mcp.mjs
 *   node scripts/install-github-mcp.mjs --version v1.12.0
 *   node scripts/install-github-mcp.mjs --check      # verify an existing install
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, chmodSync, rmSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { homedir, tmpdir, platform, arch } from "node:os";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";

const REPO = "github/github-mcp-server";
const DEFAULT_VERSION = "v1.12.0";

const argv = process.argv.slice(2);
const checkOnly = argv.includes("--check");
const versionArg = (() => {
  const i = argv.indexOf("--version");
  return i === -1 ? DEFAULT_VERSION : argv[i + 1] || DEFAULT_VERSION;
})();

/** Where a PATH-visible user binary belongs on each platform. */
const BIN_DIR = platform() === "win32" ? join(homedir(), "bin") : join(homedir(), ".local", "bin");
const BIN_NAME = platform() === "win32" ? "github-mcp-server.exe" : "github-mcp-server";
const BIN_PATH = join(BIN_DIR, BIN_NAME);

/** Release asset naming, which is goreleaser's convention, not Node's. */
function assetName() {
  const a = arch() === "arm64" ? "arm64" : arch() === "x64" ? "x86_64" : arch();
  switch (platform()) {
    case "win32":
      return { file: `github-mcp-server_Windows_${a}.zip`, zip: true };
    case "darwin":
      return { file: `github-mcp-server_Darwin_${a}.tar.gz`, zip: false };
    case "linux":
      return { file: `github-mcp-server_Linux_${a}.tar.gz`, zip: false };
    default:
      return null;
  }
}

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: "utf8", shell: true, ...opts });

// ── check ────────────────────────────────────────────────────────────────────
function report() {
  const onPath = run(platform() === "win32" ? "where" : "which", ["github-mcp-server"]);
  const found = (onPath.status ?? 1) === 0;
  const ver = found ? run("github-mcp-server", ["--version"]).stdout?.trim() : null;
  const token = process.env.GITHUB_PERSONAL_ACCESS_TOKEN;

  console.log(`\nGitHub MCP server\n${"=".repeat(64)}`);
  console.log(`  binary       ${found ? `found — ${(ver || "").split("\n")[1] || ver}` : `NOT on PATH (expected ${BIN_PATH})`}`);
  console.log(`  PATH dir     ${BIN_DIR}${found ? "" : "  <-- add this to PATH if the install just ran"}`);
  console.log(
    `  token        ${token ? `GITHUB_PERSONAL_ACCESS_TOKEN set (${token.length} chars)` : "GITHUB_PERSONAL_ACCESS_TOKEN NOT set"}`,
  );
  if (!token) {
    console.log(
      `\n  Set it, then restart the terminal so the variable is inherited:\n` +
        (platform() === "win32"
          ? `    setx GITHUB_PERSONAL_ACCESS_TOKEN "<token>"\n`
          : `    echo 'export GITHUB_PERSONAL_ACCESS_TOKEN=<token>' >> ~/.bashrc\n`) +
        `  Scopes: repo, read:org, workflow.  Create at https://github.com/settings/tokens\n`,
    );
  }
  return found && Boolean(token);
}

if (checkOnly) process.exit(report() ? 0 : 1);

// ── install ──────────────────────────────────────────────────────────────────
const asset = assetName();
if (!asset) {
  console.error(`Unsupported platform: ${platform()}/${arch()}`);
  process.exit(1);
}

if ((run("gh", ["--version"]).status ?? 1) !== 0) {
  console.error(
    [
      "The GitHub CLI (gh) is required — it is how this script downloads and",
      "authenticates against the release. Install it first:",
      "  winget install GitHub.cli      /      brew install gh",
      "Then: gh auth login",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

const work = join(tmpdir(), `ghmcp-${Date.now()}`);
mkdirSync(work, { recursive: true });
console.log(`\nInstalling GitHub MCP server ${versionArg} (${platform()}/${arch()})`);

try {
  const checksums = `github-mcp-server_${versionArg.replace(/^v/, "")}_checksums.txt`;
  const dl = run("gh", [
    "release", "download", versionArg,
    "--repo", REPO,
    "--pattern", asset.file,
    "--pattern", checksums,
    "--dir", work,
  ]);
  if ((dl.status ?? 1) !== 0) {
    console.error(`Download failed:\n${dl.stderr || dl.stdout}`);
    process.exit(1);
  }

  // Verify BEFORE unpacking. An archive you have already extracted is an archive
  // you have already trusted.
  const manifest = readFileSync(join(work, checksums), "utf8");
  const expected = manifest
    .split("\n")
    .map((l) => l.trim().split(/\s+/))
    .find((p) => p[1]?.replace(/^\*/, "") === asset.file)?.[0];
  if (!expected) {
    console.error(`No checksum for ${asset.file} in ${checksums} — refusing to install.`);
    process.exit(1);
  }
  const actual = createHash("sha256").update(readFileSync(join(work, asset.file))).digest("hex");
  if (actual !== expected) {
    console.error(`CHECKSUM MISMATCH — refusing to install.\n  expected ${expected}\n  actual   ${actual}`);
    process.exit(1);
  }
  console.log(`  sha256 verified against the release manifest`);

  const unpack = asset.zip
    ? run("tar", ["-xf", join(work, asset.file), "-C", work]) // bsdtar on Win10+ reads zip
    : run("tar", ["-xzf", join(work, asset.file), "-C", work]);
  if ((unpack.status ?? 1) !== 0) {
    console.error(`Unpack failed:\n${unpack.stderr || unpack.stdout}`);
    process.exit(1);
  }

  const produced = readdirSync(work).find((f) => f === BIN_NAME);
  if (!produced) {
    console.error(`Archive did not contain ${BIN_NAME}. Contents: ${readdirSync(work).join(", ")}`);
    process.exit(1);
  }

  mkdirSync(BIN_DIR, { recursive: true });
  writeFileSync(BIN_PATH, readFileSync(join(work, produced)));
  if (platform() !== "win32") chmodSync(BIN_PATH, 0o755);
  console.log(`  installed to ${BIN_PATH}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

const ok = report();
console.log(
  ok
    ? "Ready. Restart Claude Code, then check with /mcp — github should show connected.\n"
    : "Install finished, but the checks above are not all green. Fix them, then restart Claude Code.\n",
);
process.exit(ok ? 0 : 1);
