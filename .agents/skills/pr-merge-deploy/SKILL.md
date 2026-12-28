---
name: pr-merge-deploy
description: >-
  Use this skill when the user asks to raise a GitHub Pull Request (MR/PR),
  verify diffs and CI checks, merge the PR into main, trigger a Vercel
  production deployment, and verify the live URL in this repository
  (vishal-shinde-portfolio / vsvshinde1994/vsvshinde1994.github.io) or sibling
  repos.
---

# PR, Merge & Deploy Workflow

End-to-end procedure for shipping changes safely: feature branch → verify →
open PR → inspect diff & CI checks → merge (only when explicitly authorized) →
trigger Vercel production deployment → verify live endpoints.

## Safety Rules

- Never stage, commit, echo, or log secrets, `.env*` files, API tokens, or
  passphrases.
- Leave unrelated untracked files alone (in `vishal-shinde-portfolio`, keep
  `index.html` untracked unless the user explicitly asks to include it).
- Only merge a PR when the user explicitly authorized merging it. Otherwise,
  stop after opening the PR and report the PR URL and check status.
- Never merge if CI checks fail or if the diff contains unintended edits to
  auth verification, secrets, `.env*`, or CI workflows — stop and flag them.

## Step 1: Verify & Raise PR

1. Inspect repository state:
   - `git status -s`
   - `git branch --show-current`
   - `git diff`
2. If currently on `main` (or default branch), create a descriptive feature
   branch:
   - `git checkout -b <type>/<short-slug>` (e.g., `feat/merge-deploy-button`,
     `fix/button-cursor`).
3. Run project checks before pushing:
   - For `vishal-shinde-portfolio` (Next.js):
     `npx next typegen && npx tsc --noEmit && npm run lint && npm run build`
   - For other projects: inspect `package.json` scripts and run the relevant
     typecheck/lint/build commands.
4. Stage only the intended files (never `git add -A` when unrelated untracked
   files exist), commit, and push:
   - `git add <file1> <file2> ...`
   - `git commit -m "<concise summary>"`
   - `git push -u origin <branch>`
5. Open the Pull Request with the GitHub CLI (`gh`):
   - `gh pr create --title "<title>" --body "<summary and verification notes>"`

## Step 2: Review & Merge PR

1. Verify the PR diff and check status:
   - `gh pr diff <pr-number>`
   - `gh pr checks <pr-number>`
2. Wait for pending CI checks if any are running (`gh pr checks <pr-number> --watch`).
   - If a GitHub Actions workflow pushes a commit to the PR branch (for example,
     `rebuild-cv.yml` updating `public/Vishal_Shinde_Resume.pdf`), sync with
     `git pull --rebase` and inspect the updated diff before merging.
   - Stop and report if any check fails.
3. Once explicitly authorized and checks are green, merge cleanly:
   - `gh pr merge <pr-number> --squash --delete-branch`
4. Sync local default branch:
   - `git checkout main && git pull --ff-only`

## Step 3: Trigger & Verify Vercel Production Deployment

For `vishal-shinde-portfolio` (`vsvshinde1994/vsvshinde1994.github.io`):

- **Team ID**: `team_HSNdg2rsK8LFp42AYlHIoFqy`
- **Project ID**: `prj_n7Wg8w2kiq6mhAxa3HF9I9QcPKJS`
- **GitHub `repoId`**: `1504221462`
- **Production URL**: `https://vishal-shinde-portfolio-coral.vercel.app`

1. Read the `deployments-cicd` skill (and `vercel-plugin_vercel` tool schemas
   if using MCP tools) before deploying.
2. Trigger production deployment:
   - Via MCP `vercel-plugin_vercel` `create_deployment`:
     `teamId: "team_HSNdg2rsK8LFp42AYlHIoFqy"`,
     `requestBody: { name: "vishal-shinde-portfolio", project: "prj_n7Wg8w2kiq6mhAxa3HF9I9QcPKJS", target: "production", gitSource: { type: "github", repoId: 1504221462, ref: "main" } }`.
   - Or if `vercel` CLI is installed locally: `vercel --prod`.
3. Poll `get_deployment` until `readyState` is `READY` or `ERROR`.
   - If `ERROR`, fetch build logs via `list_deployment_events` (`builds: 1`),
     diagnose the root cause, fix on a branch, and report clearly.
4. Verify the live site with `web_fetch_vercel_url`:
   - `https://vishal-shinde-portfolio-coral.vercel.app/`
   - `https://vishal-shinde-portfolio-coral.vercel.app/agent/`
   - `https://vishal-shinde-portfolio-coral.vercel.app/api/auth/me/`
   - `https://vishal-shinde-portfolio-coral.vercel.app/api/content-agent/status/`

## Report Format

Reply concisely with:
- **PR**: URL, number, and status (`open` or `merged` + merge commit SHA)
- **Checks**: pass/fail summary
- **Deployment**: Vercel deployment ID, target, state, and live URL
- **Verification**: HTTP statuses and key JSON fields checked
