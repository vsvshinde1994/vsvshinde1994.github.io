---
name: code-review
description: >-
  Use this skill to run a structured Principal Engineer code review on local
  changes or a GitHub Pull Request in this repository
  (vishal-shinde-portfolio / vsvshinde1994/vsvshinde1994.github.io) or any
  sibling project. Also documents the latest PR comment review commands.
---

# Code Review Agent Workflow

Structured review process combining deterministic checks (TypeScript, ESLint,
static export build) with targeted security, correctness, and UX review.

## Latest PR Review Commands (GitHub Comments)

This repository includes `.github/workflows/code-review.yml`, which runs:
- **Automatically** on every PR (`opened`, `synchronize`, `reopened`,
  `ready_for_review`).
- **On demand** via PR comment commands:
  - `/review` — Re-run a full line-by-line PR review using Gemini CLI.
  - `@gemini-cli /review` — Trigger Gemini CLI PR review explicitly.
- Other common ecosystem commands (if adding Qodo PR-Agent or Claude Code Action):
  - PR-Agent (`qodo-ai/pr-agent`): `/review`, `/describe`, `/improve`, `/ask <question>`
  - Claude Code Action (`anthropics/claude-code-action`): `@claude review this PR` (setup via `/install-github-app`)

> **Secret Setup:** Automated AI reviews activate once `GEMINI_API_KEY` is added
> under **GitHub Repo → Settings → Secrets and variables → Actions**. Until then,
> deterministic TypeScript + ESLint checks still run on every PR.

## Step 1: Collect Diff & Run Deterministic Checks

1. Inspect changes:
   - Local diff: `git status -s && git diff` (or `git diff main...HEAD`)
   - Open PR: `gh pr view <pr-number> --json number,title,url,files` and `gh pr diff <pr-number>`
2. Run local checks:
   - `npx next typegen && npx tsc --noEmit && npm run lint`
   - Optional static export sanity check: `STATIC_EXPORT=true` (matching `.github/workflows/deploy.yml`)

## Step 2: Review Checklist (Concrete Issues Only)

Flag findings strictly by severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`):

1. **Security (`CRITICAL` / `HIGH`)**
   - Hardcoded secrets, tokens, `.env*` files, or passphrases in code/logs.
   - Auth/session integrity in `src/lib/contentAgentAuth.ts` (HMAC verification, `timingSafeEqual`, `HttpOnly`/`SameSite`/`Secure` cookies, CSRF state checks).
   - Unsanitized HTML / `dangerouslySetInnerHTML`, open redirects, or unvalidated external URLs.
   - Unintended modifications to `.github/workflows/*` permissions or secrets handling.
2. **Next.js 16 / React 19 Correctness (`HIGH` / `MEDIUM`)**
   - Server vs Client Component boundaries (`"use client"` only where state/effects/browser APIs are needed).
   - Static export safety (`output: "export"` compatibility for GitHub Pages build).
   - Error handling for external API calls (Gemini 429/503 retries, GitHub API errors).
   - Unnecessary re-renders or impure render logic.
3. **Accessibility, Performance & Hygiene (`MEDIUM` / `LOW`)**
   - Keyboard focus rings, ARIA labels, semantic HTML, WCAG AA contrast.
   - Unrelated untracked files (keep `index.html` untracked in this repo unless explicitly requested).
   - Unused imports, dead code, or overly broad `any` casts.

## Step 3: Report Format

Return a concise, high-signal review:
- **Summary**: 1–2 sentences describing the change.
- **Checks**: `typegen`, `tsc --noEmit`, `eslint` pass/fail.
- **Findings**: Grouped by `CRITICAL` / `HIGH` / `MEDIUM` / `LOW` with `path:line` and concrete fix suggestions.
- **Verdict**: `APPROVE`, `APPROVE WITH NITS`, or `REQUEST CHANGES`.
