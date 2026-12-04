# Sandbox image for unattended Claude Code runs.
#
# Pinned by digest-bearing tag rather than `:latest` — the whole point of this
# image is that an unattended run is reproducible. Bump it deliberately.
FROM node:22.20.0-bookworm-slim

# Tools the agent actually needs. Kept small on purpose: every package here is
# something a compromised run can use.
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates \
      curl \
      git \
      jq \
      openssh-client \
      procps \
      ripgrep \
      python3 \
      python3-venv \
  && rm -rf /var/lib/apt/lists/*

# Non-root from here on. Nothing in this image should ever need root.
RUN useradd --create-home --shell /bin/bash agent \
 && mkdir -p /work /home/agent/.claude \
 && chown -R agent:agent /work /home/agent

USER agent
WORKDIR /work

ENV NPM_CONFIG_PREFIX=/home/agent/.npm-global
ENV PATH=/home/agent/.npm-global/bin:$PATH

# The CLI plus the MCP servers that would otherwise cold-start on every session.
# Versions come from mcp-lock.json — regenerate that with `node scripts/sbom.mjs --pin`
# and update these when you intend to move.
RUN npm install -g \
      @anthropic-ai/claude-code \
      @upstash/context7-mcp@4.0.5 \
      chrome-devtools-mcp@1.8.0 \
      @playwright/mcp@0.0.80 \
      firecrawl-mcp@3.24.0 \
      promptfoo

# A cost ceiling the model cannot talk its way past. `--max-budget-usd` works
# only for `claude -p`, which is exactly what unattended runs use.
ENV CLAUDE_SANDBOX_MAX_BUDGET_USD=10

CMD ["bash"]
