#!/usr/bin/env node
// Global PreToolUse hook (Bash): context-window protection only.
// Claude Code passes the tool input as JSON via stdin. Exit code 2 = refuse and send feedback to Claude.
//
// Safety refusals (rm -rf of a root/home target, force pushes, git clean -f, hard resets of 2+ commits,
// chmod 777, curl | sh, dd onto a device, cat .env, DROP/TRUNCATE/DELETE on a database-client line) live
// in ONE place: the agent-flow plugin's safety-guard and branch-guard hooks, which cover Bash and PowerShell,
// locally and in the cloud. agent-flow is enabled globally (templates/global-settings.json), so this hook
// keeps no second, diverging list (the old list here refused a commit message
// that mentioned DROP TABLE and missed PowerShell).

let raw = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (raw += c));
process.stdin.on("end", () => {
  let cmd = "";
  let background = false;
  try {
    const d = JSON.parse(raw);
    cmd = d.tool_input?.command || d.command || "";
    background = d.tool_input?.run_in_background === true;
  } catch {}
  // A background command's output goes to a file, not into context, and ctx_execute cannot run in
  // the background: the flow runs heavy checks that way, so never redirect them.
  if (!cmd || background) process.exit(0);
  check(cmd);
  process.exit(0);
});

function ctxRedirect(suggestion) {
  process.stderr.write(
    "[CONTEXT WINDOW PROTECTION] This command likely produces large output that will flood your context window and compound token cost for the rest of the session.\n" +
      `→ ${suggestion}\n` +
      "  (No ctx_* tools in this session, e.g. a cloud run? Bound the output instead: `| tail -40`, `| grep -c`.)\n",
  );
  process.exit(2);
}

// grep tests each line separately, so a multi-line command matches if any line does.
const anyLine = (re, cmd) => cmd.split("\n").some((l) => re.test(l));

function check(cmd) {
  // Context window protection: commands below flood the context window; Claude has
  // dedicated tools that keep raw output sandboxed. Skip when output is already limited.
  if (anyLine(/\|\s*(head|tail|wc|grep\s+-c|awk|cut)\b/, cmd)) return;

  if (anyLine(/(npm\s+(run\s+)?test|npx\s+(vitest|jest|mocha|playwright)|pytest(\s|$)|go\s+test|cargo\s+test|gradlew\s+test)/i, cmd))
    ctxRedirect(`Use ctx_execute instead: call mcp__plugin_context-mode_context-mode__ctx_execute(language='shell', code='${cmd}'). Only your printed summary enters context — not the raw test output.`);
  if (anyLine(/npm\s+run\s+(build|lint|typecheck|check|compile)/, cmd))
    ctxRedirect(`Use ctx_execute instead: call mcp__plugin_context-mode_context-mode__ctx_execute(language='shell', code='${cmd}'). Print only errors/warnings — not the full output.`);
  if (anyLine(/^(grep|rg)\s/, cmd))
    ctxRedirect("Use the Grep tool instead of Bash grep/rg. It supports regex, glob filters, and context lines — and keeps raw results out of the context window.");
  if (anyLine(/^find\s/, cmd))
    ctxRedirect("Use the Glob tool instead of Bash find. It supports ** patterns and keeps directory listings out of context.");
  if (anyLine(/^cat\s+\S/, cmd) && !anyLine(/\|/, cmd))
    ctxRedirect("Use the Read tool instead of cat. It keeps file content out of raw context and supports offset/limit for surgical reads (e.g. offset:50, limit:30).");
  if (anyLine(/^ls\s+.*-[a-zA-Z]*R/, cmd))
    ctxRedirect("Use the Glob tool instead of ls -R. It keeps directory trees out of context and supports ** patterns.");
  if (anyLine(/git\s+log/, cmd) && !anyLine(/(-n\s*[1-9]|--oneline\s+-[0-9]|-[0-9]+\s*$|\|\s*(head|tail))/i, cmd))
    ctxRedirect(`Use ctx_execute for git log to keep output sandboxed: mcp__plugin_context-mode_context-mode__ctx_execute(language='shell', code='${cmd}'). Or add -n 15 to limit output.`);
}
