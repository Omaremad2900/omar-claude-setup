#!/usr/bin/env bash
# session-start-global.sh — records session time and reports repository state.
echo "$(date +%s)" > "$HOME/.claude/.session-start-time"

if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
	branch="$(git branch --show-current)"
	[ -z "$branch" ] && branch="detached HEAD"
	dirty="$(git status --porcelain)"
	upstream="$(git rev-parse --abbrev-ref --symbolic-full-name '@{u}' 2>/dev/null)"

	printf 'Repository: %s | Branch: %s' "$(basename "$(git rev-parse --show-toplevel)")" "$branch"
	[ -n "$dirty" ] && printf ' | WARNING: uncommitted changes'
	if [ -n "$upstream" ]; then
		behind="$(git rev-list HEAD..@{u} --count 2>/dev/null || printf '0')"
		[ "$behind" -gt 0 ] 2>/dev/null && printf ' | WARNING: %s commit(s) behind %s' "$behind" "$upstream"
	fi
	printf '\n'
fi
