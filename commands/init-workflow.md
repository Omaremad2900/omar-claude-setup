---
description: Initialize the AI Developer Workflow (ADW) in a new project. Sets up global-ready hooks, local configuration, and .gitignore protection for workflow artifacts.
---

This command initializes the AI Workflow for the current repository.

## What it does

1. **Creates Local Rules**: Sets up a base `CLAUDE.md` if it doesn't exist.
2. **Scaffolds Hooks**:
   - `.claude/hooks/session-start.sh`
   - `.claude/hooks/pre-tool-use.sh`
   - `.claude/hooks/verify-before-stop.sh`
3. **Configures Settings**: Adds the hooks to `.claude/settings.json`.
4. **Protects Workflow Artifacts**: Adds `.gitignore` entries to keep machine-specific files out of version control.

## Steps

### 1. Create CLAUDE.md (if missing)

```bash
if [ ! -f CLAUDE.md ]; then
  cat > CLAUDE.md << 'EOF'
# Project Rules

## Stack
<!-- TODO: fill in your stack -->

## Key Commands
- `npm run dev` — start dev server
- `npm run build` — build for production
- `npm run typecheck` — run tsc --noEmit
- `npm run lint` — run eslint
- `npm test` — run tests

## Conventions
<!-- TODO: fill in your conventions -->
EOF
  echo "Created CLAUDE.md"
fi
```

### 2. Scaffold .claude directory and hooks

```bash
mkdir -p .claude/hooks

cat > .claude/hooks/session-start.sh << 'EOF'
#!/usr/bin/env bash
# Project session start hook
echo "Project: $(basename $(pwd))"
[ -f progress.txt ] && echo "=== Recent progress ===" && tail -20 progress.txt
EOF
chmod +x .claude/hooks/session-start.sh

cat > .claude/settings.json << 'EOF'
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          { "type": "command", "command": "bash .claude/hooks/session-start.sh", "async": true }
        ]
      }
    ]
  }
}
EOF
echo "Scaffolded .claude/ hooks and settings"
```

### 3. Add .gitignore entries for workflow artifacts

Append the following block to `.gitignore` (create it if it does not exist). These files are machine/session-specific and must never be committed:

```bash
cat >> .gitignore << 'EOF'

# ── Claude AI Workflow Artifacts ────────────────────────────────────────────
# These files are auto-generated per-session and contain local state.
# They must NOT be committed to version control.
progress.txt
retro-*.md
HANDOFF.md
.claude/memory/
.claude/local.json
# NOTE: prd.json is intentionally NOT gitignored.
# For /new-app projects, prd.json contains locked stack decisions that must
# persist across sessions, machines, and team members. Commit it.
# For standalone projects, prd.json is a feature tracker — also worth committing.
EOF
echo "Updated .gitignore with workflow artifact entries"
```

### 4. Verify

```bash
echo ""
echo "✓ Init complete. Files created/updated:"
[ -f CLAUDE.md ]            && echo "  CLAUDE.md"
[ -f .claude/settings.json ] && echo "  .claude/settings.json"
[ -f .claude/hooks/session-start.sh ] && echo "  .claude/hooks/session-start.sh"
grep -q "prd.json" .gitignore 2>/dev/null && echo "  .gitignore (workflow artifacts protected)"
echo ""
echo "Next steps:"
echo "  1. Edit CLAUDE.md with your project stack and conventions"
echo "  2. Run /create-prd to generate a prd.json task list"
echo "  3. Run /ralph to execute tasks autonomously"
```

## Usage

Simply run: `/init-workflow`

## What gets gitignored

| File | Why |
|------|-----|
| `prd.json` | **Committed** — contains locked stack decisions for /new-app projects |
| `progress.txt` | Session log — machine/developer specific |
| `retro-*.md` | Retrospective notes — personal, not team artifacts |
| `HANDOFF.md` | Context handoff — session specific |
| `.claude/memory/` | Claude's auto-memory — local to this machine |
| `.claude/local.json` | Local overrides — must not override teammates' settings |

## Next Steps after Running

- Customize `CLAUDE.md` with your project's tech stack and conventions
- Customize `.claude/rules/` for project-specific coding standards
- Your global agents (`agent-flow:architect`, `agent-flow:qa`, `pm`, `ralph`, etc.) are already available!