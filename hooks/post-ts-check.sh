#!/usr/bin/env bash
# post-ts-check.sh – Inline quality scan + real tsc --noEmit after writing a TypeScript file
# Async (non-blocking). Prints warnings to stderr for Claude to see.
# Receives tool output JSON on stdin.

command -v node &>/dev/null || exit 0

# Read stdin once so both checks can use it
INPUT=$(cat)

# ── Phase 1: fast inline pattern checks ─────────────────────────────────────
node -e "
  const data = process.argv[1];
  try {
    const input = JSON.parse(data);
    const filepath = input.tool_input?.file_path || '';

    if (!/\.(ts|tsx|js|jsx|mts|cts)$/.test(filepath)) process.exit(0);
    if (/node_modules|\.test\.|\.spec\.|__tests__|\.d\.ts$/.test(filepath)) process.exit(0);

    const content = input.tool_input?.content || input.tool_input?.new_string || '';
    if (!content) process.exit(0);

    const warnings = [];

    const consoleLogs = (content.match(/console\.(log|debug)\(/g) || []).length;
    if (consoleLogs > 0)
      warnings.push('console.log found (' + consoleLogs + 'x) — use ctx.logger instead');

    const anyUsage = (content.match(/:\s*any\b/g) || []).length;
    if (anyUsage > 0)
      warnings.push('\"any\" type found (' + anyUsage + 'x) — use unknown or proper types');

    if (/catch\s*\(\s*\w+\s*\)/.test(content) &&
        !/ catch\s*\(\s*\w+\s*:\s*unknown\s*\)/.test(content))
      warnings.push('Untyped catch block — use catch (error: unknown)');

    const todos = (content.match(/\/\/\s*(TODO|FIXME|HACK|XXX):/gi) || []).length;
    if (todos > 0)
      warnings.push('TODO/FIXME comments found (' + todos + 'x) — resolve or track in prd.json');

    if (/process\.env\.[A-Z_]+/.test(content) &&
        !/config|env\.ts|env\.js/.test(filepath))
      warnings.push('Direct process.env access — consider centralizing in config layer');

    if (warnings.length > 0) {
      const fname = filepath.split(/[\\\/]/).pop() || filepath;
      process.stderr.write('\n⚠  TS-CHECK: ' + fname + '\n');
      warnings.forEach(w => process.stderr.write('   → ' + w + '\n'));
      process.stderr.write('\n');
    }
  } catch (e) {}
" -- "$INPUT"

# ── Phase 2: real tsc --noEmit ───────────────────────────────────────────────
# Extract the file path that was just written
FILEPATH=$(node -e "
  try {
    const d = JSON.parse(process.argv[1]);
    process.stdout.write(d.tool_input?.file_path || '');
  } catch(e) {}
" -- "$INPUT" 2>/dev/null)

# Only run tsc for TypeScript source files
[[ -z "$FILEPATH" ]] && exit 0
[[ ! "$FILEPATH" =~ \.(ts|tsx|mts|cts)$ ]] && exit 0
[[ "$FILEPATH" =~ (node_modules|\.test\.|\.spec\.|__tests__|\.d\.ts) ]] && exit 0

# Walk up from the file's directory to find the nearest tsconfig.json
DIR=$(dirname "$FILEPATH")
TSROOT=""
while [[ -n "$DIR" && "$DIR" != "." ]]; do
  if [[ -f "$DIR/tsconfig.json" ]]; then
    TSROOT="$DIR"
    break
  fi
  PARENT=$(dirname "$DIR")
  [[ "$PARENT" == "$DIR" ]] && break
  DIR="$PARENT"
done

[[ -z "$TSROOT" ]] && exit 0

# Pick the tsc binary: local node_modules first, then global
if [[ -f "$TSROOT/node_modules/.bin/tsc" ]]; then
  TSC_BIN="$TSROOT/node_modules/.bin/tsc"
elif command -v tsc &>/dev/null; then
  TSC_BIN="tsc"
else
  TSC_BIN=""
fi

[[ -z "$TSC_BIN" ]] && exit 0

# Run tsc --noEmit (30 s timeout if available, cap at 10 lines)
if command -v timeout &>/dev/null && timeout --version 2>&1 | grep -q 'GNU\|coreutils'; then
  TSC_OUT=$(cd "$TSROOT" && timeout 30 "$TSC_BIN" --noEmit 2>&1 | head -10) || true
else
  TSC_OUT=$(cd "$TSROOT" && "$TSC_BIN" --noEmit 2>&1 | head -10) || true
fi

if [[ -n "$TSC_OUT" ]]; then
  echo "" >&2
  echo "🔴 TypeScript errors (tsc --noEmit):" >&2
  echo "$TSC_OUT" >&2
  echo "" >&2
fi

exit 0