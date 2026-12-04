---
description: Sync ~/.claude/rules into the Antigravity/Gemini mirror so both tools enforce identical standards. Run after editing any file in rules/.
allowed-tools: Bash, Read
---

# /sync-antigravity — Push rule changes to Antigravity

`~/.claude/rules/` is the single source of truth. Antigravity reads its copy from
`~/.gemini/config/skills/full-stack-domain-rules/references/`. This command keeps them identical.

## Steps

1. Run the sync script and show its output verbatim:

   ```bash
   bash ~/.claude/scripts/sync-antigravity.sh
   ```

2. If the script reports `ORPHAN IN MIRROR` files, list them and ask the user whether to delete them from the mirror — never delete automatically.

3. If the script reports a `WARNING` about missing `~/.gemini/AGENTS.md` or empty global workflows, tell the user the Antigravity parity layer is incomplete and offer to re-create it.

4. If a rule file was **added** (not just updated), remind the user to also add it to the Reference Rules table in `~/.gemini/AGENTS.md` and `~/.claude/CLAUDE.md` if not already there — check both and patch them if missing.

## Notes

- Never edit files in the mirror directory directly — changes there get overwritten on next sync.
- `--check` mode (`bash ~/.claude/scripts/sync-antigravity.sh --check`) reports drift without copying; useful in /status.
