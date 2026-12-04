---
description: Smart git commit — diffs, drafts a conventional commit message, stages, and commits.
---

Create a git commit for the current changes.

## Steps

1. **Inspect state**
   ```bash
   git status
   git diff --staged
   git diff
   git log -5 --oneline
   ```

2. **Analyze changes**
   - What type of change is this? (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`)
   - What is the scope? (component, module, or service name)
   - What is the one-line summary? (imperative mood, present tense, ≤72 chars)
   - Are there breaking changes?

3. **Safety check before staging**
   - No `.env` files or secrets in the diff
   - No unintended debug code (`console.log`, `debugger`, `TODO: remove`)
   - No large generated files or compiled output

4. **Stage and commit**
   - Stage specific files by name — never `git add -A` blindly
   - Use conventional commit format:
     ```
     type(scope): short description

     - bullet point detail if needed
     - another detail if needed

     Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>
     ```

5. **Confirm** with `git log -1 --stat`

If `$ARGUMENTS` is provided, use it as guidance for the commit message scope or type.
