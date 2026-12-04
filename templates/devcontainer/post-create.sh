#!/usr/bin/env bash
# Runs once when the sandbox container is created.
#
# Deliberately does NOT copy host credentials in. Authenticate inside the
# container with `claude` — the token lands in the named volume and persists,
# and the host's own ~/.claude is never reachable from here.
set -euo pipefail

echo "── claude-agent-sandbox ──────────────────────────────────────────────"
echo "Workspace : $(pwd)"
echo "Config    : ${CLAUDE_CONFIG_DIR:-unset}"
echo "Node      : $(node --version)"
echo "Claude    : $(claude --version 2>/dev/null || echo 'not authenticated yet')"

# Install the platform into the container's own config dir, if the repo is here.
if [ -f "scripts/install.mjs" ]; then
  echo
  echo "Platform repo detected — installing into ${CLAUDE_CONFIG_DIR}"
  node scripts/install.mjs || echo "install.mjs reported problems; continuing"
fi

cat <<'EOF'

This container is the security boundary for unattended runs.
Inside it, the agent can reach /work and the network — nothing else.

  1. claude                        authenticate once (persists in the volume)
  2. claude -p "<task>" \
       --max-budget-usd "${CLAUDE_SANDBOX_MAX_BUDGET_USD:-10}"

The budget flag is the only HARD cost cap that exists. Use it on every
unattended invocation — that is where runaway spend actually happens.
EOF
