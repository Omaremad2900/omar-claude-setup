#!/usr/bin/env bash
# ralph-loop.sh — Multi-session autonomous PRD executor
# Each iteration spawns a fresh Claude session with clean context.
# Memory persists via: git history, progress.txt, prd.json status.
#
# Usage:
#   bash ~/.claude/scripts/ralph-loop.sh [prd.json] [project-dir]
#
# Env vars:
#   RALPH_MAX_ITER   — max iterations before giving up (default: 30)
#   RALPH_SKIP_PERMS — set to "1" to pass --dangerously-skip-permissions
#
# Requires: node (for prd.json parsing), claude CLI in PATH

set -uo pipefail

PRD="${1:-prd.json}"
DIR="${2:-.}"
PROGRESS="$DIR/progress.txt"
MAX_ITER="${RALPH_MAX_ITER:-30}"
SKIP_PERMS="${RALPH_SKIP_PERMS:-0}"

# ── Validation ────────────────────────────────────────────────────────────────

if ! command -v claude &>/dev/null; then
  echo "❌ claude CLI not found in PATH"
  exit 1
fi

if ! command -v node &>/dev/null; then
  echo "❌ node not found — required for prd.json parsing"
  exit 1
fi

if [[ ! -f "$PRD" ]]; then
  echo "❌ prd.json not found: $PRD"
  echo "   Run /create-prd first to generate it"
  exit 1
fi

# ── Helpers ───────────────────────────────────────────────────────────────────

get_next_story() {
  node -e "
    try {
      const prd = JSON.parse(require('fs').readFileSync('$PRD', 'utf8'));
      const stories = prd.stories || prd.tasks || [];
      const pending = stories.find(s => !s.passes && !s.completed && !s.done && s.status !== 'done' && s.status !== 'blocked');
      if (pending) process.stdout.write(JSON.stringify(pending));
    } catch(e) {
      process.stderr.write('prd.json parse error: ' + e.message + '\n');
    }
  " 2>/dev/null
}

get_story_title() {
  node -e "
    try {
      const s = JSON.parse(process.argv[1]);
      process.stdout.write(s.title || s.name || s.id || 'Untitled');
    } catch(e) { process.stdout.write('Story'); }
  " "$1" 2>/dev/null
}

count_pending() {
  node -e "
    try {
      const prd = JSON.parse(require('fs').readFileSync('$PRD', 'utf8'));
      const stories = prd.stories || prd.tasks || [];
      const n = stories.filter(s => !s.passes && !s.completed && !s.done && s.status !== 'done' && s.status !== 'blocked').length;
      process.stdout.write(String(n));
    } catch(e) { process.stdout.write('?'); }
  " 2>/dev/null
}

count_completed() {
  node -e "
    try {
      const prd = JSON.parse(require('fs').readFileSync('$PRD', 'utf8'));
      const stories = prd.stories || prd.tasks || [];
      const n = stories.filter(s => s.passes || s.completed || s.done || s.status === 'done').length;
      process.stdout.write(String(n));
    } catch(e) { process.stdout.write('0'); }
  " 2>/dev/null
}

# Extract last error signature from progress.txt
get_last_error() {
  if [[ ! -f "$PROGRESS" ]]; then
    echo ""
    return
  fi
  grep -E "^(ERROR:|FAILED:|Status: BLOCKED)" "$PROGRESS" 2>/dev/null | tail -1
}

# ── Main loop ─────────────────────────────────────────────────────────────────

echo ""
echo "┌─────────────────────────────────────────────────┐"
echo "│  🤖 Ralph Loop — Autonomous PRD Executor         │"
echo "├─────────────────────────────────────────────────┤"
echo "│  PRD   : $PRD"
echo "│  Dir   : $DIR"
echo "│  MaxIter: $MAX_ITER"
echo "└─────────────────────────────────────────────────┘"
echo ""

# Circuit breaker: track last 3 error signatures
CB_ERR_1=""
CB_ERR_2=""
CB_ERR_3=""
HALF_ITER=$(( MAX_ITER / 2 ))

# Cost tracker: limits iterations per story
CURRENT_STORY_ID=""
STORY_STAGNATION_COUNT=0

for i in $(seq 1 "$MAX_ITER"); do

  STORY_JSON=$(get_next_story)

  if [[ -z "$STORY_JSON" ]]; then
    echo ""
    echo "✅ All stories complete — finished in $((i - 1)) iterations"
    exit 0
  fi

  STORY_TITLE=$(get_story_title "$STORY_JSON")
  REMAINING=$(count_pending)

  # Track stagnation to prevent runaway costs
  if [[ "$STORY_TITLE" == "$CURRENT_STORY_ID" ]]; then
    ((STORY_STAGNATION_COUNT++))
  else
    CURRENT_STORY_ID="$STORY_TITLE"
    STORY_STAGNATION_COUNT=1
  fi

  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
  echo " Iteration $i / $MAX_ITER  |  Remaining: $REMAINING"
  echo " Story: $STORY_TITLE"
  echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

  # ── Halfway warning ──────────────────────────────────────────────────────────
  if [[ $i -eq $HALF_ITER ]]; then
    DONE=$(count_completed)
    if [[ "$DONE" == "0" ]]; then
      echo ""
      echo "⚠️  [RALPH WARNING] Halfway through max iterations ($HALF_ITER/$MAX_ITER) with 0 completions."
      echo "   Check progress.txt for blockers — consider stopping and reviewing manually."
      echo ""
    fi
  fi

  # Load accumulated learnings (last 50 lines — keeps context manageable)
  LEARNINGS="(none yet)"
  if [[ -f "$PROGRESS" ]]; then
    LEARNINGS=$(tail -n 50 "$PROGRESS")
  fi

  # Build list of available rules to prevent token bloat
  AVAILABLE_RULES="Available Rules:"
  for f in "$DIR/.claude/rules/"*.md; do
    [[ -f "$f" ]] && AVAILABLE_RULES+=$'\n   - '$(basename "$f")
  done

  # Build flags
  CLAUDE_FLAGS="--print --cwd $DIR"
  if [[ "$SKIP_PERMS" == "1" ]]; then
    CLAUDE_FLAGS="$CLAUDE_FLAGS --dangerously-skip-permissions"
  fi

  # Spawn fresh Claude session
  # shellcheck disable=SC2086
  claude $CLAUDE_FLAGS "$(cat <<PROMPT
You are Ralph, an autonomous developer executing one user story from a PRD.
Each iteration you get a fresh context — memory lives in prd.json and progress.txt.

## Your Current Story
$STORY_JSON

## Accumulated Learnings (from previous iterations)
$LEARNINGS

## Execution Protocol
1. Read CLAUDE.md. Read ONLY the specific rules from .claude/rules/ that are strictly relevant to your task:
$AVAILABLE_RULES
2. Read prd.json to understand all stories and their dependencies
3. Implement this story completely — no placeholders, no stubs
4. Run the project's verification commands (typecheck, lint, tests)
5. If ALL checks pass:
   - Mark this story complete in prd.json: set \`"passes": true\` or \`"status": "done"\`
   - Append to progress.txt:
     === Story: $STORY_TITLE ($(date +%Y-%m-%d)) ===
     Status: DONE
     Learnings: [what you discovered, patterns used, file locations]
     Gotchas: [anything that was tricky]
   - Commit: git commit -m "feat: $STORY_TITLE"
6. If checks FAIL: debug and fix until they pass — do NOT give up unless truly blocked
7. If truly blocked: set \`"status": "blocked"\` in prd.json, write blocker reason to progress.txt

Report final status as SUCCESS or BLOCKED with reason.
PROMPT
  )" 2>&1 | tee -a "$PROGRESS"

  echo ""

  # ── Circuit breaker ──────────────────────────────────────────────────────────
  LAST_ERR=$(get_last_error)
  CB_ERR_3="$CB_ERR_2"
  CB_ERR_2="$CB_ERR_1"
  CB_ERR_1="$LAST_ERR"

  if [[ -n "$CB_ERR_1" && "$CB_ERR_1" == "$CB_ERR_2" && "$CB_ERR_2" == "$CB_ERR_3" ]]; then
    echo ""
    echo "🛑 [CIRCUIT BREAKER] Same error repeated 3 times in a row:"
    echo "   $CB_ERR_1"
    echo "   Stopping ralph loop to prevent infinite retry."
    echo ""
    echo "$(date '+%Y-%m-%d %H:%M') STUCK — circuit breaker triggered after $i iterations" >> "$PROGRESS"
    echo "Error: $CB_ERR_1" >> "$PROGRESS"
    exit 2
  fi

  # ── Stagnation Cost Breaker ──────────────────────────────────────────────────
  if [[ $STORY_STAGNATION_COUNT -gt 8 ]]; then
    echo ""
    echo "🛑 [FINANCIAL CIRCUIT BREAKER] Spend limit reached for a single task."
    echo "   Ralph has spent 8 consecutive iterations without completing '$STORY_TITLE'."
    echo "   Halting to prevent runaway API costs."
    echo ""
    echo "$(date '+%Y-%m-%d %H:%M') BLOCKED — Spend circuit breaker triggered on '$STORY_TITLE'" >> "$PROGRESS"
    exit 2
  fi

  # ── Stale story check ────────────────────────────────────────────────────────
  NEXT=$(get_next_story)
  if [[ "$NEXT" == "$STORY_JSON" ]]; then
    echo "⚠️  Story was NOT marked complete — check progress.txt for details"
    echo "   Will retry in next iteration..."
  fi

  sleep 5

done

echo ""
echo "⚠️  Reached max iterations ($MAX_ITER) without completing all stories"
echo "   Review prd.json — some stories may be blocked"
exit 1
