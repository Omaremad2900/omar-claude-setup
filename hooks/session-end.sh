#!/bin/bash
# SessionEnd hook: Log session as JSON for analytics.
# $CLAUDE_SESSION_END_REASON: clear | resume | logout | prompt_input_exit | other

REASON="${CLAUDE_SESSION_END_REASON:-other}"
NOW_ISO=$(date -u '+%Y-%m-%dT%H:%M:%SZ')
NOW_EPOCH=$(date +%s)
CWD=$(pwd)
LOG="$HOME/.claude/session-log.txt"

# Calculate duration from session start timestamp
DURATION=0
START_FILE="$HOME/.claude/.session-start-time"
if [[ -f "$START_FILE" ]]; then
  START=$(cat "$START_FILE" 2>/dev/null || echo 0)
  if [[ "$START" -gt 0 ]]; then
    DURATION=$(( (NOW_EPOCH - START) / 60 ))
  fi
  rm -f "$START_FILE"
fi

# Build JSON entry (single line, newline-delimited JSON)
JSON="{\"timestamp\":\"${NOW_ISO}\",\"cwd\":\"${CWD}\",\"duration_minutes\":${DURATION},\"exit_reason\":\"${REASON}\",\"tasks_completed\":null,\"errors_encountered\":null}"

# Append to log (keep last 500 entries)
echo "$JSON" >> "$LOG"
tail -500 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"

exit 0
