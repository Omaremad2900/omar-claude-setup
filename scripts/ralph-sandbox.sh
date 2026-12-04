#!/usr/bin/env bash
# ralph-sandbox.sh - Launch the autonomous loop inside a secure Docker container
# Keeps your host machine completely isolated from agent side-effects.

if ! command -v docker &>/dev/null; then
  echo "❌ Error: Docker is not installed or not running."
  echo "Please install Docker Desktop to use the Sandbox environment."
  exit 1
fi

PROJECT_DIR=$(pwd)
PRD="${1:-prd.json}"
IMAGE_NAME="claude-sandbox-base"

# Build the sandbox environment once and cache it
if ! docker image inspect "$IMAGE_NAME" &>/dev/null; then
  echo "📦 Building secure sandbox image (first run only)..."
  docker build -t "$IMAGE_NAME" - <<EOF
FROM node:20-bullseye
RUN apt-get update && apt-get install -y jq git curl && rm -rf /var/lib/apt/lists/*
RUN npm install -g @anthropic-ai/claude-code
EOF
  echo "✅ Image built successfully."
fi

echo ""
echo "🐳 Booting Claude Secure Sandbox..."
echo "📂 Mounting Project: $PROJECT_DIR"
echo "🔐 Mounting Credentials: ~/.claude"
echo ""

# Run the agent! Connects project dir, local auth, and drops straight into Ralph Loop.
docker run -it --rm \
  --name "claude-sandbox-session" \
  -v "$PROJECT_DIR:/workspace" \
  -v "$HOME/.claude:/root/.claude" \
  -w /workspace \
  "$IMAGE_NAME" \
  bash /root/.claude/scripts/ralph-loop.sh "$PRD" "/workspace"
