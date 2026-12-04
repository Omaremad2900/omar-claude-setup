#!/usr/bin/env bash
# Sync ~/.claude/rules (source of truth) into the Antigravity/Gemini mirror.
# Usage: bash ~/.claude/scripts/sync-antigravity.sh [--check]
#   --check  report drift only, copy nothing (exit 1 if drifted)

set -euo pipefail

SRC="$HOME/.claude/rules"
DEST="$HOME/.gemini/config/skills/full-stack-domain-rules/references"
GLOBAL_AGENTS="$HOME/.gemini/AGENTS.md"
WORKFLOWS="$HOME/.gemini/antigravity/global_workflows"

CHECK_ONLY=false
[ "${1:-}" = "--check" ] && CHECK_ONLY=true

mkdir -p "$DEST"

drifted=0
synced=0
added=0

for f in "$SRC"/*.md; do
  b=$(basename "$f")
  if [ ! -f "$DEST/$b" ]; then
    if $CHECK_ONLY; then
      echo "MISSING IN MIRROR: $b"
      drifted=$((drifted + 1))
    else
      cp "$f" "$DEST/$b"
      echo "ADDED:   $b"
      added=$((added + 1))
    fi
  elif ! diff -q "$f" "$DEST/$b" >/dev/null 2>&1; then
    if $CHECK_ONLY; then
      echo "DRIFTED: $b"
      drifted=$((drifted + 1))
    else
      cp "$f" "$DEST/$b"
      echo "UPDATED: $b"
      synced=$((synced + 1))
    fi
  fi
done

# Warn about mirror files with no source (never delete automatically)
for f in "$DEST"/*.md; do
  b=$(basename "$f")
  [ -f "$SRC/$b" ] || echo "ORPHAN IN MIRROR (no source in ~/.claude/rules): $b"
done

# Sanity checks on the rest of the parity layer
[ -f "$GLOBAL_AGENTS" ] || echo "WARNING: $GLOBAL_AGENTS missing — global Antigravity rules not installed"
[ -d "$WORKFLOWS" ] && [ -n "$(ls -A "$WORKFLOWS" 2>/dev/null)" ] || echo "WARNING: $WORKFLOWS empty — global workflows not installed"

if $CHECK_ONLY; then
  if [ "$drifted" -gt 0 ]; then
    echo "Result: $drifted file(s) out of sync. Run without --check to sync."
    exit 1
  fi
  echo "Result: mirror in sync."
else
  echo "Result: $added added, $synced updated, mirror at $DEST"
fi
