# Antigravity Developer Rules — Workspace Guide

This file defines the independent, high-level developer rules for Antigravity in this workspace.

---

## 🎯 Tech Stack Overview
This workspace is a full-stack environment using the following primary technologies:
- **Backend**: NestJS, Supabase (PostgreSQL, Edge Functions, Auth, Storage)
- **Frontend**: Next.js (App Router), React
- **Mobile**: React Native (Expo Router)
- **Tooling**: TypeScript (Strict), Docker, CI/CD pipelines (GitHub Actions)

---

## 🚀 Core Directives

- **Fast Path First**: For bug fixes, typos, or small changes scoped to ≤3 files, skip planning and validation. Diagnose, implement, and verify directly. (See `QuickFixWorkflow` skill).
- **Plan Before Code**: For non-trivial changes, database schema modifications, or new features, always enter Planning Mode first. Create or update `implementation_plan.md` and wait for explicit user approval before modifying code.
- **Language**: English for code (naming, comments, DTOs, docs). User-facing text must match the target project's language (English, German, or Arabic).
- **Atomic Operations**: Perform one logical change per task/commit. Keep edits focused.

---

## 🛠️ Workflows & Skills Index

Whenever a task is received, trigger the corresponding skill workflow:

| Workflow | How to Trigger / Execute |
|---|---|
| **Full Feature Development** | Use the `FullCycleWorkflow` skill. Execute all 12 phases in order (UX -> PM -> PRD validation -> Architecture -> Story decomposition -> Branching -> Implementation -> QA/Judge -> Self-Improve -> Verification -> Retrospective). |
| **New Greenfield Project** | Use the `NewAppScaffolding` skill. Follow the 6-phase flow from Discovery questions to Scaffold, Feature implementation, Quality Gates, and Handoff. |
| **Bug Fix / Tweak** | Use the `QuickFixWorkflow` skill. Surgical 5-step flow: Understand -> Implement -> Verify -> Targeted QA -> Commit. |
| **Code Review / Merge Gate** | Use the `CodeReviewQA` skill. Run parallel QA, Security-Auditor, and Judge scoring checks. Output the exact JSON layout and `JUDGE_SCORE: 0.XX` card. |
| **Git Commit / Branching** | Use the `GitWorkflow` skill. Stage files surgically by name, perform secrets check, and draft a Conventional Commit message. |
| **Debugging / Troubleshooting**| Use the `SystematicDebugging` skill. Form ranked hypotheses, test them top-down, identify root cause, fix and verify. |
| **Security Audit** | Use the `SecurityAudit` skill. Run the 6-dimension checklist (Auth, Input validation, SQLi/Command injection, Data exposure, Secrets, Network). |
| **Pre-Deploy / Release** | Use the `DevOpsDeployment` skill. Run build verification, environment validation, and platform-specific checks (Vercel, Railway, Expo, Supabase). |

---

## 📚 Reference Rules & Standards

All detailed coding standards, security requirements, and framework-specific patterns are available in the references folder of the domain rules skill:
- **TypeScript**: [typescript.md](~/.gemini/config/skills/full-stack-domain-rules/references/typescript.md) (Strict mode, satisfies over as, explicit return types)
- **Code Quality**: [code-quality.md](~/.gemini/config/skills/full-stack-domain-rules/references/code-quality.md) (YAGNI, KISS, DRY, early returns)
- **Security**: [security.md](~/.gemini/config/skills/full-stack-domain-rules/references/security.md) (SQLi/XSS prevention, secrets config, input schema check)
- **Database**: [database.md](~/.gemini/config/skills/full-stack-domain-rules/references/database.md) (UUID keys, indexes on FKs, idempotent migrations)
- **NestJS**: [nestjs.md](~/.gemini/config/skills/full-stack-domain-rules/references/nestjs.md) (Module isolation, DI constructor injection, exceptions)
- **Next.js**: [nextjs.md](~/.gemini/config/skills/full-stack-domain-rules/references/nextjs.md) (Server/Client boundary, Server Actions, route auth)
- **React Native**: [expo.md](~/.gemini/config/skills/full-stack-domain-rules/references/expo.md) (Expo Router, NativeWind, secure store tokens)
- **Supabase**: [supabase.md](~/.gemini/config/skills/full-stack-domain-rules/references/supabase.md) (Non-negotiable RLS, client vs admin key context)
- **Observability**: [observability.md](~/.gemini/config/skills/full-stack-domain-rules/references/observability.md) (logger context, correlation IDs, Sentry)
- **Performance**: [performance.md](~/.gemini/config/skills/full-stack-domain-rules/references/performance.md) (N+1 block, Parallel Promise.all, memoization)
- **Accessibility**: [accessibility.md](~/.gemini/config/skills/full-stack-domain-rules/references/accessibility.md) (WCAG 2.1 AA baseline, semantic tags)

---

## 💾 Context & Memory Management

- **Context Window**: Follow [context-management.md](~/.gemini/config/skills/full-stack-domain-rules/references/context-management.md) to conserve token usage. Read specific line ranges, use `grep_search` to avoid full reads, and batch edits.
- **claude-mem**: Save key architectural decisions, codebase findings, and lessons learned into `claude-mem` to maintain continuity across sessions.
