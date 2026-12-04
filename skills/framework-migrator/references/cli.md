# `migrate` CLI Command — Specification

## Overview

The `migrate` command is a shell script that invokes the framework-migrator skill
via Claude Code (`claude -p`) or directly as a trigger phrase.

The CLI is flexible — it adapts its interface based on context:
- If arguments are provided, parse them and run
- If run with no arguments, enter interactive wizard mode

---

## Usage Patterns

```bash
# Explicit flags
migrate --from react-vite --to nextjs --src ./my-app --out ./my-app-next

# Positional (auto-detect source)
migrate ./my-app nextjs

# Interactive wizard (no args)
migrate
```

---

## Script: `migrate.sh`

```bash
#!/usr/bin/env bash
# migrate — Framework migration CLI
# Usage: migrate [src] [target] | migrate --from <framework> --to <framework> --src <path>
# Install: chmod +x migrate.sh && sudo mv migrate.sh /usr/local/bin/migrate

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# ── Colour helpers ────────────────────────────────────────────────
RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'
CYAN='\033[0;36m'; BOLD='\033[1m'; RESET='\033[0m'

info()    { echo -e "${CYAN}ℹ ${RESET}$*"; }
success() { echo -e "${GREEN}✓ ${RESET}$*"; }
warn()    { echo -e "${YELLOW}⚠ ${RESET}$*"; }
error()   { echo -e "${RED}✗ ${RESET}$*" >&2; exit 1; }
header()  { echo -e "\n${BOLD}$*${RESET}"; }

# ── Supported migration paths ─────────────────────────────────────
SUPPORTED_TARGETS=("nextjs" "vite" "nuxt" "expo" "bun")

show_help() {
  header "migrate — Framework Migration Tool"
  echo ""
  echo "  ${BOLD}Usage:${RESET}"
  echo "    migrate [src_path] [target]"
  echo "    migrate --from <framework> --to <target> --src <path> [--out <path>]"
  echo "    migrate                          # interactive wizard"
  echo ""
  echo "  ${BOLD}Supported targets:${RESET}"
  echo "    nextjs   React/Vite or CRA → Next.js (App Router)"
  echo "    vite     CRA → Vite + React"
  echo "    nuxt     Vue 3 + Vite → Nuxt 3"
  echo "    expo     React Native (bare) → Expo managed"
  echo "    bun      Node.js/Express → Bun/Elysia"
  echo ""
  echo "  ${BOLD}Examples:${RESET}"
  echo "    migrate ./my-react-app nextjs"
  echo "    migrate --from react-vite --to nextjs --src ./app --out ./app-next"
  echo ""
}

# ── Wizard mode ───────────────────────────────────────────────────
wizard_mode() {
  header "🚀 Framework Migration Wizard"
  echo ""

  read -rp "$(echo -e "${CYAN}Source project path${RESET} [.]: ")" SRC_PATH
  SRC_PATH="${SRC_PATH:-.}"
  [[ -d "$SRC_PATH" ]] || error "Directory not found: $SRC_PATH"

  echo ""
  info "Supported targets: ${SUPPORTED_TARGETS[*]}"
  read -rp "$(echo -e "${CYAN}Target framework${RESET}: ")" TARGET

  read -rp "$(echo -e "${CYAN}Output directory${RESET} [${SRC_PATH}-${TARGET}]: ")" OUT_PATH
  OUT_PATH="${OUT_PATH:-${SRC_PATH}-${TARGET}}"
}

# ── Argument parsing ──────────────────────────────────────────────
SRC_PATH=""
TARGET=""
OUT_PATH=""
FROM_FRAMEWORK=""

if [[ $# -eq 0 ]]; then
  wizard_mode
elif [[ "$1" == "--help" || "$1" == "-h" ]]; then
  show_help; exit 0
elif [[ "$1" == "--from" ]]; then
  # Flag style
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --from)  FROM_FRAMEWORK="$2"; shift 2 ;;
      --to)    TARGET="$2";         shift 2 ;;
      --src)   SRC_PATH="$2";       shift 2 ;;
      --out)   OUT_PATH="$2";       shift 2 ;;
      *)       error "Unknown argument: $1" ;;
    esac
  done
else
  # Positional style: migrate <src> <target>
  SRC_PATH="${1:-.}"
  TARGET="${2:-}"
  OUT_PATH="${3:-}"
fi

# ── Validate ──────────────────────────────────────────────────────
[[ -d "$SRC_PATH" ]] || error "Source directory not found: $SRC_PATH"
[[ -n "$TARGET" ]]   || error "Target framework is required. Run 'migrate --help' for options."

TARGET_LOWER="$(echo "$TARGET" | tr '[:upper:]' '[:lower:]')"
VALID=false
for t in "${SUPPORTED_TARGETS[@]}"; do
  [[ "$TARGET_LOWER" == "$t" ]] && VALID=true && break
done
[[ "$VALID" == true ]] || warn "Target '$TARGET' is not in the known list — proceeding anyway."

OUT_PATH="${OUT_PATH:-${SRC_PATH%/}-${TARGET_LOWER}}"

# ── Summary ───────────────────────────────────────────────────────
header "Migration Summary"
echo ""
echo "  Source:  $SRC_PATH"
[[ -n "$FROM_FRAMEWORK" ]] && echo "  From:    $FROM_FRAMEWORK"
echo "  Target:  $TARGET"
echo "  Output:  $OUT_PATH"
echo ""

read -rp "$(echo -e "${YELLOW}Proceed?${RESET} [Y/n]: ")" CONFIRM
CONFIRM="${CONFIRM:-Y}"
[[ "$CONFIRM" =~ ^[Yy]$ ]] || { info "Aborted."; exit 0; }

# ── Build Claude prompt ───────────────────────────────────────────
PROMPT="Migrate the project at '${SRC_PATH}' to ${TARGET}."
[[ -n "$FROM_FRAMEWORK" ]] && PROMPT="Migrate the '${FROM_FRAMEWORK}' project at '${SRC_PATH}' to ${TARGET}."
PROMPT+=" Output the migrated project to '${OUT_PATH}'."
PROMPT+=" Follow the framework-migrator skill: scan first, produce a migration plan, then execute it fully after I approve."

# ── Invoke Claude ─────────────────────────────────────────────────
if command -v claude &>/dev/null; then
  info "Handing off to Claude Code..."
  echo ""
  claude "$PROMPT"
else
  header "Claude Code not found"
  echo ""
  warn "Install Claude Code to run migrations automatically:"
  echo "  npm install -g @anthropic-ai/claude-code"
  echo ""
  info "Alternatively, paste this prompt into Claude.ai:"
  echo ""
  echo "  $PROMPT"
  echo ""
fi
```

---

## Installation Instructions

After the skill generates `scripts/migrate.sh`, install with:

```bash
chmod +x scripts/migrate.sh
sudo mv scripts/migrate.sh /usr/local/bin/migrate
```

Or for a user-local install (no sudo):
```bash
mkdir -p ~/.local/bin
cp scripts/migrate.sh ~/.local/bin/migrate
chmod +x ~/.local/bin/migrate
# Make sure ~/.local/bin is in your PATH
```

Verify:
```bash
migrate --help
```
