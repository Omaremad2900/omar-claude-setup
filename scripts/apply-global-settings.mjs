#!/usr/bin/env node
// settings.json is no longer tracked -- it is an output file that Claude Code
// rewrites continuously. templates/global-settings.json holds the reviewed
// intent. This script moves between the two.
//
//   node scripts/apply-global-settings.mjs            show the drift, change nothing
//   node scripts/apply-global-settings.mjs --push     template -> settings.json
//   node scripts/apply-global-settings.mjs --pull     settings.json -> template
//
// --push applies reviewed intent to the installed copy. --pull promotes a live
// change into the tracked template after stripping known machine-local values;
// review the git diff afterwards and delete any one-off session grants.

import { readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const LIVE = join(ROOT, "settings.json");
const TPL = join(ROOT, "templates", "global-settings.json");

// Machine-local values: expected to differ per machine, never reported as drift,
// never written into the tracked template, and never overwritten by --push.
const LOCAL_ENV_KEYS = ["OTEL_RESOURCE_ATTRIBUTES"];

const mode = process.argv.includes("--push") ? "push"
  : process.argv.includes("--pull") ? "pull" : "check";

for (const [label, p] of [["settings.json", LIVE], ["template", TPL]]) {
  if (!existsSync(p)) {
    console.error(`No ${label} at ${p}`);
    process.exit(1);
  }
}

const live = JSON.parse(readFileSync(LIVE, "utf8"));
const tpl = JSON.parse(readFileSync(TPL, "utf8"));

if (mode === "check") {
  const keys = [...new Set([...Object.keys(live), ...Object.keys(tpl)])].sort();
  let drifted = 0;
  for (const k of keys) {
    let a = live[k], b = tpl[k];
    if (k === "env") {
      a = { ...a }; b = { ...b };
      for (const e of LOCAL_ENV_KEYS) { delete a[e]; delete b[e]; }
    }
    if (k === "permissions") {
      a = { ...a }; b = { ...b };
      delete a.additionalDirectories;
      delete b.additionalDirectories;
    }
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    drifted++;
    if (k === "permissions") {
      for (const sub of ["allow", "deny", "ask"]) {
        const L = new Set(live.permissions?.[sub] || []);
        const T = new Set(tpl.permissions?.[sub] || []);
        for (const x of L) if (!T.has(x)) console.log(`  live only   ${sub}: ${x}`);
        for (const x of T) if (!L.has(x)) console.log(`  template only ${sub}: ${x}`);
      }
    } else {
      console.log(`  differs: ${k}`);
    }
  }
  console.log(drifted
    ? `\n${drifted} key(s) differ. --pull to promote live changes, --push to reset from template.`
    : "In sync.");
  process.exit(0);
}

if (mode === "push") {
  // Preserve this machine's local values across the overwrite.
  const keep = {};
  for (const e of LOCAL_ENV_KEYS) if (live.env?.[e] !== undefined) keep[e] = live.env[e];
  const additionalDirectories = live.permissions?.additionalDirectories || [];
  const next = {
    ...tpl,
    env: { ...tpl.env, ...keep },
    permissions: { ...tpl.permissions, additionalDirectories },
  };
  copyFileSync(LIVE, LIVE + ".pre-push.bak");
  writeFileSync(LIVE, JSON.stringify(next, null, 2) + "\n", "utf8");
  JSON.parse(readFileSync(LIVE, "utf8"));
  console.log(`settings.json written from template (kept ${Object.keys(keep).join(", ") || "no env keys"} and ${additionalDirectories.length} additional director${additionalDirectories.length === 1 ? "y" : "ies"} local). Backup: settings.json.pre-push.bak`);
} else {
  const next = structuredClone(live);
  for (const e of LOCAL_ENV_KEYS) delete next.env?.[e];
  if (next.permissions) next.permissions.additionalDirectories = [];
  writeFileSync(TPL, JSON.stringify(next, null, 2) + "\n", "utf8");
  JSON.parse(readFileSync(TPL, "utf8"));
  console.log("template updated from settings.json.");
  console.log("Known machine-local values were removed. Review `git diff templates/global-settings.json` and remove any one-off session grants before committing.");
}
