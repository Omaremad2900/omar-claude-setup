---
description: Post-merge release flow. Generates a CHANGELOG.md entry, bumps the version in package.json/pyproject.toml/go.mod, creates a git tag, and optionally triggers a deploy. Run after the PR is merged to main.
---

Cut release for: $ARGUMENTS

Run this command after the PR has been merged to `main`. It closes the release loop: version bump → changelog → git tag → optional deploy trigger.

---

## Step 1 — Preflight

```bash
git fetch origin
git checkout main
git pull origin main
git branch --show-current   # must be main
git status --short           # must be clean
```

- If not on main: `git checkout main && git pull origin main`
- If working tree is dirty: STOP. Ask the user to commit or stash first.

---

## Step 2 — Gather Release Context

Read the following files to understand what was shipped:

1. `prd.json` — list all features where `status: "done"` since the last release tag
2. `progress.txt` — last 20 lines for recent activity context
3. Most recent `retro-*.md` file — summary of what was delivered

Also run:
```bash
git log $(git describe --tags --abbrev=0)..HEAD --oneline
```
(If no prior tag exists, use: `git log --oneline`)

Capture `$COMMIT_LOG` — list of commits since last release.

---

## Step 3 — Detect Current Version

Check for version files in this priority order:

1. `package.json` → read `"version"` field
2. `pyproject.toml` → read `[tool.poetry] version` or `[project] version`
3. `go.mod` → read `module` + check for `v*` tags
4. `VERSION` file → read raw string
5. None found → `$CURRENT_VERSION = "0.0.0"` (first release)

Store as `$CURRENT_VERSION`.

---

## Step 4 — Determine Next Version

Ask the user:

> Current version: `$CURRENT_VERSION`  
> What type of release is this?
> - `patch` — bug fixes, hotfixes (0.0.X)
> - `minor` — new features, backward-compatible (0.X.0)
> - `major` — breaking changes (X.0.0)

Wait for input. Compute `$NEXT_VERSION` using semantic versioning:
- patch: increment Z in X.Y.Z
- minor: increment Y, reset Z to 0
- major: increment X, reset Y and Z to 0

Confirm: "Next version will be `v$NEXT_VERSION`. Correct?"

---

## Step 5 — Bump Version File

Update the version in the detected file from Step 3:

**package.json:**
```bash
npm version $NEXT_VERSION --no-git-tag-version
```
or use string replacement if npm is not available.

**pyproject.toml:**
Replace `version = "$CURRENT_VERSION"` with `version = "$NEXT_VERSION"`

**VERSION file:**
```bash
echo "$NEXT_VERSION" > VERSION
```

**go.mod:**
go modules use git tags, not file versions. Skip file edit — tag will be created in Step 7.

---

## Step 6 — Generate CHANGELOG Entry

If `CHANGELOG.md` does not exist, create it with a header:
```markdown
# Changelog

All notable changes to this project will be documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.0.0/)
Semantic Versioning: https://semver.org/
```

Prepend (add at top after header) a new release block:

```markdown
## [v$NEXT_VERSION] — $TODAY

### Added
<!-- list new features from prd.json done stories -->

### Fixed
<!-- list bug fixes from commit log and retro -->

### Changed
<!-- list changed behaviour -->

### Security
<!-- list security fixes (from hotfixes or security-auditor findings) -->

### Internal
<!-- list refactors, dependency updates, tooling changes -->
```

Populate each section by:
- Mapping prd.json `done` features → Added / Changed
- Mapping `hotfix/*` commits → Fixed
- Mapping retro action items that were implemented → Fixed / Changed
- Mapping `chore:` / `build:` commits → Internal
- Mapping `agent-flow:security-auditor` findings addressed → Security

**Leave empty sections out** — do not print `### Fixed` if there are no fixes.

Show the generated changelog entry to the user and ask: "Does this look correct? Edit it now if needed, then confirm."
Wait for confirmation before continuing.

---

## Step 7 — Commit Version Bump + Changelog

```bash
git add CHANGELOG.md [version-file]
git commit -m "chore(release): v$NEXT_VERSION"
git push origin main
```

---

## Step 8 — Create Git Tag

```bash
git tag -a "v$NEXT_VERSION" -m "Release v$NEXT_VERSION"
git push origin "v$NEXT_VERSION"
```

This tag is the source of truth for the release. CI/CD pipelines typically listen for `v*` tags to trigger deploys.

---

## Step 9 — Deploy Trigger (conditional)

Ask the user: "Should I trigger a deploy now?"

**If yes and Vercel MCP is available**: use Vercel MCP to trigger a production deployment.
**If yes and deploy is script-based**: ask the user for the deploy command and run it.
**If no**: skip. The git tag will trigger CI/CD automatically if configured.

---

## Step 10 — Print Release Card

```
╔══════════════════════════════════════════════════════════════╗
║  RELEASE COMPLETE ✓                                          ║
╠══════════════════════════════════════════════════════════════╣
║  Project  : $PROJECT_NAME                                    ║
║  Version  : $CURRENT_VERSION  →  v$NEXT_VERSION              ║
║  Tag      : v$NEXT_VERSION                                   ║
║  Date     : $TODAY                                           ║
╠══════════════════════════════════════════════════════════════╣
║  Shipped                                                     ║
║    [N features, M fixes from changelog]                      ║
╠══════════════════════════════════════════════════════════════╣
║  Files updated                                               ║
║    ✓ CHANGELOG.md                                            ║
║    ✓ [version file]                                          ║
╠══════════════════════════════════════════════════════════════╣
║  Next step                                                   ║
║    Run /retrospective if not done yet                        ║
║    Start next feature: /full-cycle "[next feature]"          ║
╚══════════════════════════════════════════════════════════════╝
```

---

## Decision Table

| Situation | Action |
|---|---|
| First release ever | Use `v0.1.0` as next version |
| Only hotfixes merged | Use `patch` bump |
| New features shipped | Use `minor` bump |
| Breaking API change | Use `major` bump |
| No version file found | Create `VERSION` file with `0.0.0`, then bump |
| Monorepo with multiple packages | Ask user which packages to bump, repeat Steps 5-8 per package |