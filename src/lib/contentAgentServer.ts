import crypto from "crypto";
import type { PortfolioData } from "@/data/portfolio";
import {
  isValidPortfolioPatch,
  parseLocalInstruction,
  type PortfolioPatch,
} from "@/lib/contentAgent";

export interface AuthCheckResult {
  ok: boolean;
  status: number;
  error?: string;
}

function digestSecret(value: string): Buffer {
  return crypto.createHash("sha256").update(value).digest();
}

export function verifyOwnerPassphrase(provided: string | null): AuthCheckResult {
  const expected = process.env.AGENT_PASSPHRASE?.trim();
  if (!expected) {
    return {
      ok: false,
      status: 503,
      error:
        "Server secret AGENT_PASSPHRASE is not configured. Add it in Vercel Environment Variables (or .env.local).",
    };
  }

  if (!provided || !provided.trim()) {
    return {
      ok: false,
      status: 401,
      error: "Owner passphrase required.",
    };
  }

  const a = digestSecret(provided.trim());
  const b = digestSecret(expected);
  if (!crypto.timingSafeEqual(a, b)) {
    return {
      ok: false,
      status: 401,
      error: "Invalid passphrase.",
    };
  }

  return { ok: true, status: 200 };
}

export class OutOfContentScopeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutOfContentScopeError";
  }
}

export interface ProposalResult {
  patch: PortfolioPatch;
  engine: "gemini" | "local-parser";
  model?: string;
}

const SYSTEM_PROMPT = `You are a structured Portfolio Content Sync Agent.
You ONLY edit portfolio CONTENT data stored in src/data/portfolio.ts (profile text, metrics, experience, projects, skills, education, footerNote).
You CANNOT modify React components, CSS, styling, colors, themes, Tailwind classes, layout, overlays, buttons, icons, animations, routes, authentication, storage, voice features, or application code.

If the user's request asks to change UI, layout, styling, colors, dark/light theme, Tailwind classes, CSS, cursor, fonts, spacing, overlays, buttons, modals, components, routes, authentication/passphrase storage, features (e.g. voice mode), APIs, or code — OR mixes content and UI/code changes — DO NOT rewrite siteDescription or targetRoles to pretend the feature exists. Instead, return ONLY:
{
  "unsupported": true,
  "reason": "Routing to Code / UI Agent because this request edits UI styling, layout, or application components."
}

Otherwise, convert the user's plain-English content edit request into a JSON object matching:
{
  "summary": "Short human-readable description of the change",
  "operations": [ ... ]
}

Supported operation shapes (return ONLY valid JSON, no markdown fences):
1. { "type": "update_profile", "fields": { /* subset of PortfolioData.profile */ } }
2. { "type": "add_experience", "item": { "company", "role", "period", "location", "summary?", "highlights": [], "tags": [] }, "prepend": true }
3. { "type": "update_experience", "company": "Company substring", "fields": { /* partial */ }, "addHighlight?": "string", "addTag?": "string" }
4. { "type": "add_project", "item": { "id", "title", "subtitle", "problem", "architecture", "outcome", "tags": [], "githubUrl?", "liveUrl?", "status?" }, "prepend": true }
5. { "type": "update_project", "match": "id or title substring", "fields": { /* partial */ }, "addTag?": "string" }
6. { "type": "add_skill", "category": "Category name", "skills": ["Skill 1"], "description?": "string" }
7. { "type": "update_education", "fields": { /* partial */ } }
8. { "type": "add_metric", "item": { "value": "string", "label": "string" } }

Rules:
- Use "MM/YYYY – MM/YYYY" or "MM/YYYY – Present" for experience periods.
- Do not fabricate facts the user did not supply; keep placeholder text explicit if details are missing.
- Keep existing fields unchanged unless requested.`;

export async function proposePortfolioPatch(
  instruction: string,
  currentPortfolio: PortfolioData,
): Promise<ProposalResult> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    const localPatch = parseLocalInstruction(instruction, currentPortfolio);
    if (!localPatch) {
      throw new Error(
        "GEMINI_API_KEY is not configured, and the instruction did not match the built-in local patterns. Add GEMINI_API_KEY in Vercel or try patterns like: 'Update my headline to ...', 'Update my Zscaler role to ...', 'Add skill X to Frontend Core', or 'Add project Title: description'.",
      );
    }
    return { patch: localPatch, engine: "local-parser" };
  }

  const { parsed, model } = await callGeminiJson(
    SYSTEM_PROMPT,
    `Current portfolio JSON:\n${JSON.stringify(currentPortfolio)}\n\nRequested update:\n${instruction}`,
  );

  if (
    parsed &&
    typeof parsed === "object" &&
    (parsed as Record<string, unknown>).unsupported === true
  ) {
    const reason = (parsed as Record<string, unknown>).reason;
    throw new OutOfContentScopeError(
      typeof reason === "string" && reason.trim()
        ? reason.trim()
        : "This agent only edits portfolio content in src/data/portfolio.ts, not UI or application code.",
    );
  }

  if (!isValidPortfolioPatch(parsed)) {
    throw new Error("Gemini API returned an unsupported patch structure.");
  }

  return { patch: parsed, engine: "gemini", model };
}

export interface PullRequestResult {
  prUrl: string;
  prNumber: number;
  branch: string;
  commitSha: string;
}

function getGitHubConfig() {
  const token = process.env.GITHUB_TOKEN?.trim();
  const repo =
    process.env.GITHUB_REPO?.trim() || "vsvshinde1994/vsvshinde1994.github.io";
  const baseBranch = process.env.GITHUB_BASE_BRANCH?.trim() || "main";
  return { token, repo, baseBranch };
}

export async function createPortfolioPullRequest(params: {
  updatedSource: string;
  summary: string;
  warningsCount: number;
}): Promise<PullRequestResult> {
  const { token, repo, baseBranch } = getGitHubConfig();
  if (!token) {
    throw new Error(
      "GITHUB_TOKEN is not configured. Add a fine-grained PAT with Contents & Pull requests read/write access in Vercel Environment Variables.",
    );
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };

  const apiBase = `https://api.github.com/repos/${repo}`;
  const targetPath = "src/data/portfolio.ts";

  // 1. Get base branch commit SHA
  const refRes = await fetch(`${apiBase}/git/ref/heads/${baseBranch}`, {
    headers,
    cache: "no-store",
  });
  if (!refRes.ok) {
    throw new Error(`Failed to read base branch "${baseBranch}" (${refRes.status}).`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const baseSha = refData.object.sha;

  // 2. Get current file SHA for update
  const fileRes = await fetch(
    `${apiBase}/contents/${targetPath}?ref=${encodeURIComponent(baseBranch)}`,
    { headers, cache: "no-store" },
  );
  if (!fileRes.ok) {
    throw new Error(`Failed to read ${targetPath} (${fileRes.status}).`);
  }
  const fileData = (await fileRes.json()) as { sha: string };

  // 3. Create new branch
  const slug = params.summary
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const branch = `content-agent/${stamp}-${slug || "update"}`;

  const createRefRes = await fetch(`${apiBase}/git/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ref: `refs/heads/${branch}`,
      sha: baseSha,
    }),
  });
  if (!createRefRes.ok) {
    const errText = await createRefRes.text().catch(() => "");
    throw new Error(
      `Failed to create branch "${branch}" (${createRefRes.status}): ${errText.slice(0, 200)}`,
    );
  }

  // 4. Commit updated portfolio.ts
  const putRes = await fetch(`${apiBase}/contents/${targetPath}`, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      message: `Content Agent: ${params.summary}`,
      content: Buffer.from(params.updatedSource, "utf-8").toString("base64"),
      sha: fileData.sha,
      branch,
    }),
  });
  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => "");
    throw new Error(
      `Failed to commit ${targetPath} (${putRes.status}): ${errText.slice(0, 200)}`,
    );
  }
  const putData = (await putRes.json()) as { commit: { sha: string } };

  // 5. Open Pull Request
  const warningNote =
    params.warningsCount > 0
      ? `\n\n> **Validation warnings:** ${params.warningsCount} warning(s) were flagged by the deterministic checker — please review dates/links before merging.`
      : "\n\n> **Validation:** No errors or warnings detected.";

  const prRes = await fetch(`${apiBase}/pulls`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: `Content update: ${params.summary}`,
      head: branch,
      base: baseBranch,
      body: `## Summary\nAutomated update submitted from the live **Site Content & CV Sync Agent**.\n\n- **Change:** ${params.summary}\n- **File updated:** \`${targetPath}\`${warningNote}\n\nThe \`Rebuild CV PDF\` GitHub Actions workflow will regenerate \`public/Vishal_Shinde_Resume.pdf\` on this PR branch automatically when configured.`,
    }),
  });
  if (!prRes.ok) {
    const errText = await prRes.text().catch(() => "");
    throw new Error(
      `Failed to open pull request (${prRes.status}): ${errText.slice(0, 200)}`,
    );
  }
  const prData = (await prRes.json()) as { html_url: string; number: number };

  return {
    prUrl: prData.html_url,
    prNumber: prData.number,
    branch,
    commitSha: putData.commit.sha,
  };
}

export function getAgentServerStatus() {
  return {
    configured: Boolean(process.env.AGENT_PASSPHRASE?.trim()),
    authRequired: true,
    llmProvider: process.env.GEMINI_API_KEY?.trim() ? "gemini" : "fallback",
    githubReady: Boolean(process.env.GITHUB_TOKEN?.trim()),
    codeAgentReady: Boolean(
      process.env.GEMINI_API_KEY?.trim() && process.env.GITHUB_TOKEN?.trim(),
    ),
    oauthReady: Boolean(
      process.env.GITHUB_CLIENT_ID?.trim() &&
        process.env.GITHUB_CLIENT_SECRET?.trim() &&
        process.env.SESSION_SECRET?.trim(),
    ),
    deployHookReady: Boolean(process.env.VERCEL_DEPLOY_HOOK_URL?.trim()),
    repo:
      process.env.GITHUB_REPO?.trim() || "vsvshinde1994/vsvshinde1994.github.io",
  };
}

// ---------------------------------------------------------------------------
// Scoped Code / UI Agent (PR-only, allow-listed frontend files)
// ---------------------------------------------------------------------------

const MAX_CODE_FILES = 3;
const MAX_CODE_FILE_BYTES = 120_000;

export function isAllowedCodePath(rawPath: string): boolean {
  const path = rawPath.trim().replace(/\\/g, "/");
  if (!path || path.startsWith("/") || path.includes("..")) return false;
  // Explicitly forbid sensitive / self-modifying / infra paths
  if (
    path.startsWith(".env") ||
    path.startsWith(".github/") ||
    path.startsWith("src/app/api/") ||
    path === "src/lib/contentAgentServer.ts" ||
    path === "next.config.ts" ||
    path === "package.json" ||
    path === "package-lock.json"
  ) {
    return false;
  }
  return (
    /^src\/components\/[A-Za-z0-9_/-]+\.tsx$/.test(path) ||
    /^src\/app\/(?:[A-Za-z0-9_/-]+\/)?(?:page|layout)\.tsx$/.test(path) ||
    path === "src/app/globals.css" ||
    path === "src/data/portfolio.ts"
  );
}

export interface CodeFileEdit {
  path: string;
  originalContent: string;
  updatedContent: string;
  exists: boolean;
}

export interface CodeProposalResult {
  summary: string;
  explanation: string;
  files: CodeFileEdit[];
  model: string;
}

function getGitHubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
}

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_FALLBACK_MODELS = [
  "gemini-3.6-flash",
  "gemini-3-flash-preview",
];
const RETRYABLE_GEMINI_STATUSES = new Set([404, 429, 500, 502, 503, 504]);

function getGeminiModelChain(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const configuredFallbacks = process.env.GEMINI_FALLBACK_MODELS?.trim();
  const fallbacks = configuredFallbacks
    ? configuredFallbacks
        .split(",")
        .map((m) => m.trim())
        .filter(Boolean)
    : DEFAULT_GEMINI_FALLBACK_MODELS;
  return Array.from(new Set([primary, ...fallbacks]));
}

async function callGeminiJson(
  systemPrompt: string,
  userPrompt: string,
): Promise<{ parsed: unknown; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const models = getGeminiModelChain();
  const failures: string[] = [];

  for (const model of models) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model,
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: "application/json",
          },
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "network error";
      failures.push(`${model}: ${msg}`);
      continue;
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      if (RETRYABLE_GEMINI_STATUSES.has(response.status)) {
        failures.push(`${model}: HTTP ${response.status}`);
        continue;
      }
      throw new Error(
        `Gemini API request failed (${response.status}, ${model}): ${errText.slice(0, 240)}`,
      );
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      failures.push(`${model}: empty response`);
      continue;
    }

    try {
      return { parsed: JSON.parse(rawText), model };
    } catch {
      failures.push(`${model}: invalid JSON`);
      continue;
    }
  }

  throw new Error(
    `All Gemini models are currently unavailable (${failures.join("; ")}). Please try again shortly.`,
  );
}

export async function proposeCodeEdit(
  instruction: string,
): Promise<CodeProposalResult> {
  const { token, repo, baseBranch } = getGitHubConfig();
  if (!token) {
    throw new Error("GITHUB_TOKEN is required for Code / UI Agent mode.");
  }
  const headers = getGitHubHeaders(token);
  const apiBase = `https://api.github.com/repos/${repo}`;

  // 1. Fetch repository tree and filter to allow-listed UI files
  const treeRes = await fetch(
    `${apiBase}/git/trees/${encodeURIComponent(baseBranch)}?recursive=1`,
    { headers, cache: "no-store" },
  );
  if (!treeRes.ok) {
    throw new Error(`Failed to list repository files (${treeRes.status}).`);
  }
  const treeData = (await treeRes.json()) as {
    tree?: Array<{ path: string; type: string }>;
  };
  const editablePaths = (treeData.tree ?? [])
    .filter((entry) => entry.type === "blob" && isAllowedCodePath(entry.path))
    .map((entry) => entry.path);

  if (editablePaths.length === 0) {
    throw new Error("No allow-listed UI files found in repository.");
  }

  // 2. Ask Gemini which 1-3 files need to be inspected/edited
  const selectResult = await callGeminiJson(
    `You select up to ${MAX_CODE_FILES} frontend files to edit for a Next.js + React + Tailwind v4 portfolio app.
Return ONLY JSON: { "files": ["path1", "path2"] } using ONLY exact paths from the provided list.
If the request tries to touch secrets, env vars, auth/passphrase endpoints, API routes, CI workflows, or package.json, return: { "unsupported": true, "reason": "..." }.`,
    `Editable files:\n${editablePaths.join("\n")}\n\nUser request:\n${instruction}`,
  );

  const sel = selectResult.parsed as Record<string, unknown>;
  if (sel?.unsupported === true) {
    throw new Error(
      typeof sel.reason === "string" && sel.reason.trim()
        ? sel.reason.trim()
        : "That file or change is outside the Code Agent's safe UI scope.",
    );
  }

  const chosenPaths = Array.isArray(sel?.files)
    ? Array.from(
        new Set(
          sel.files
            .filter((p): p is string => typeof p === "string")
            .map((p) => p.trim())
            .filter((p) => isAllowedCodePath(p)),
        ),
      ).slice(0, MAX_CODE_FILES)
    : [];

  if (chosenPaths.length === 0) {
    throw new Error(
      "Could not identify any allow-listed UI files for that request.",
    );
  }

  // 3. Read selected files from GitHub
  const originals = await Promise.all(
    chosenPaths.map(async (path) => {
      const res = await fetch(
        `${apiBase}/contents/${path}?ref=${encodeURIComponent(baseBranch)}`,
        { headers, cache: "no-store" },
      );
      if (res.status === 404) {
        return { path, content: "", exists: false };
      }
      if (!res.ok) {
        throw new Error(`Failed to read ${path} (${res.status}).`);
      }
      const data = (await res.json()) as { content?: string };
      const content = data.content
        ? Buffer.from(data.content, "base64").toString("utf-8")
        : "";
      return { path, content, exists: true };
    }),
  );

  // 4. Ask Gemini to return complete updated file contents
  const filesContext = originals
    .map(
      (f) =>
        `=== FILE: ${f.path} (${f.exists ? "existing" : "new"}) ===\n${f.content}\n=== END FILE ===`,
    )
    .join("\n\n");

  const editResult = await callGeminiJson(
    `You are a Senior Next.js + React 19 + TypeScript + Tailwind v4 UI Engineer.
Edit ONLY the provided files to satisfy the user's UI/code request.
Safety rules:
- NEVER hardcode secrets, tokens, or passphrases, and NEVER read secret env vars into client components or input values.
- NEVER modify auth verification or disable server-side passphrase checks.
- Return COMPLETE file contents for every modified file (not snippets or diffs).
- Preserve all unrelated existing functionality and imports.
- Ensure valid TypeScript/TSX and clean ESLint-compatible React 19 code (avoid setState synchronously inside useEffect).

If the request asks to bypass authentication, hardcode a passcode in frontend code, or make an unsafe change, return:
{ "unsupported": true, "reason": "Clear explanation." }

Otherwise return ONLY valid JSON:
{
  "summary": "Short PR title/summary",
  "explanation": "Brief bullet/sentence summary of the exact code changes",
  "files": [
    { "path": "exact/path.tsx", "content": "<full updated file source>" }
  ]
}`,
    `Current files:\n${filesContext}\n\nRequested UI/code change:\n${instruction}`,
  );

  const edited = editResult.parsed as Record<string, unknown>;
  if (edited?.unsupported === true) {
    throw new Error(
      typeof edited.reason === "string" && edited.reason.trim()
        ? edited.reason.trim()
        : "That request was blocked by the Code Agent safety rules.",
    );
  }

  const summary =
    typeof edited?.summary === "string" && edited.summary.trim()
      ? edited.summary.trim()
      : instruction.slice(0, 72);
  const explanation =
    typeof edited?.explanation === "string" ? edited.explanation.trim() : "";

  if (!Array.isArray(edited?.files) || edited.files.length === 0) {
    throw new Error("Gemini did not return any file edits.");
  }

  const originalMap = new Map(originals.map((o) => [o.path, o]));
  const files: CodeFileEdit[] = [];

  for (const item of edited.files.slice(0, MAX_CODE_FILES)) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const path = typeof rec.path === "string" ? rec.path.trim() : "";
    const updatedContent = typeof rec.content === "string" ? rec.content : "";
    if (!isAllowedCodePath(path)) {
      throw new Error(`Blocked disallowed file path: ${path}`);
    }
    if (!updatedContent.trim()) {
      throw new Error(`Generated empty content for ${path}.`);
    }
    if (Buffer.byteLength(updatedContent, "utf-8") > MAX_CODE_FILE_BYTES) {
      throw new Error(`Generated file too large: ${path}.`);
    }
    const orig = originalMap.get(path);
    files.push({
      path,
      originalContent: orig?.content ?? "",
      updatedContent,
      exists: orig?.exists ?? false,
    });
  }

  if (files.length === 0) {
    throw new Error("No valid file edits were produced.");
  }

  return {
    summary,
    explanation,
    files,
    model: editResult.model,
  };
}

export async function createMultiFilePullRequest(params: {
  summary: string;
  explanation: string;
  files: Array<{ path: string; content: string }>;
}): Promise<{
  prUrl: string;
  prNumber: number;
  branch: string;
  filesChanged: string[];
}> {
  const { token, repo, baseBranch } = getGitHubConfig();
  if (!token) {
    throw new Error("GITHUB_TOKEN is not configured.");
  }
  const headers = getGitHubHeaders(token);
  const apiBase = `https://api.github.com/repos/${repo}`;

  // Validate every path strictly before touching GitHub
  for (const f of params.files) {
    if (!isAllowedCodePath(f.path)) {
      throw new Error(`Blocked disallowed file path: ${f.path}`);
    }
  }

  // 1. Base branch SHA
  const refRes = await fetch(`${apiBase}/git/ref/heads/${baseBranch}`, {
    headers,
    cache: "no-store",
  });
  if (!refRes.ok) {
    throw new Error(`Failed to read base branch "${baseBranch}" (${refRes.status}).`);
  }
  const refData = (await refRes.json()) as { object: { sha: string } };
  const baseSha = refData.object.sha;

  // 2. Create feature branch
  const slug = params.summary
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, "").slice(0, 14);
  const branch = `code-agent/${stamp}-${slug || "ui-update"}`;

  const createRefRes = await fetch(`${apiBase}/git/refs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ref: `refs/heads/${branch}`,
      sha: baseSha,
    }),
  });
  if (!createRefRes.ok) {
    const errText = await createRefRes.text().catch(() => "");
    throw new Error(
      `Failed to create branch "${branch}" (${createRefRes.status}): ${errText.slice(0, 200)}`,
    );
  }

  // 3. Commit each file sequentially onto the branch
  const filesChanged: string[] = [];
  for (const f of params.files) {
    const existingRes = await fetch(
      `${apiBase}/contents/${f.path}?ref=${encodeURIComponent(branch)}`,
      { headers, cache: "no-store" },
    );
    let existingSha: string | undefined;
    if (existingRes.ok) {
      const existingData = (await existingRes.json()) as { sha?: string };
      existingSha = existingData.sha;
    }

    const body: Record<string, string> = {
      message: `Code Agent: update ${f.path} — ${params.summary}`,
      content: Buffer.from(f.content, "utf-8").toString("base64"),
      branch,
    };
    if (existingSha) body.sha = existingSha;

    const putRes = await fetch(`${apiBase}/contents/${f.path}`, {
      method: "PUT",
      headers,
      body: JSON.stringify(body),
    });
    if (!putRes.ok) {
      const errText = await putRes.text().catch(() => "");
      throw new Error(
        `Failed to commit ${f.path} (${putRes.status}): ${errText.slice(0, 200)}`,
      );
    }
    filesChanged.push(f.path);
  }

  // 4. Open PR (never auto-merges!)
  const prRes = await fetch(`${apiBase}/pulls`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      title: `UI / Code update: ${params.summary}`,
      head: branch,
      base: baseBranch,
      body: `## Summary\nAutomated React / UI update opened by the **Code / UI Agent**.\n\n- **Change:** ${params.summary}\n${params.explanation ? `- **Details:** ${params.explanation}\n` : ""}- **Files updated:**\n${filesChanged.map((p) => `  - \`${p}\``).join("\n")}\n\n> **Review required:** Changes are on branch \`${branch}\` and are **not** deployed until reviewed and merged into \`${baseBranch}\`.`,
    }),
  });
  if (!prRes.ok) {
    const errText = await prRes.text().catch(() => "");
    throw new Error(
      `Failed to open pull request (${prRes.status}): ${errText.slice(0, 200)}`,
    );
  }
  const prData = (await prRes.json()) as { html_url: string; number: number };

  return {
    prUrl: prData.html_url,
    prNumber: prData.number,
    branch,
    filesChanged,
  };
}

// ---------------------------------------------------------------------------
// Merge PR & Trigger Vercel Deploy Hook (GitHub OAuth only)
// ---------------------------------------------------------------------------

export class MergeDeployError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "MergeDeployError";
    this.status = status;
  }
}

export interface MergeDeployResult {
  merged: boolean;
  alreadyMerged: boolean;
  prNumber: number;
  prUrl: string;
  mergeCommitSha: string | null;
  deployTriggered: boolean;
  deployJobId: string | null;
  deployState: string | null;
  deployNote?: string;
}

const VERCEL_DEPLOY_HOOK_PREFIX =
  "https://api.vercel.com/v1/integrations/deploy/";

export async function mergePullRequestAndDeploy(params: {
  prNumber: number;
  expectedHeadRef?: string;
}): Promise<MergeDeployResult> {
  if (!Number.isInteger(params.prNumber) || params.prNumber <= 0) {
    throw new MergeDeployError(400, "A valid positive integer prNumber is required.");
  }

  const { token, repo, baseBranch } = getGitHubConfig();
  if (!token) {
    throw new MergeDeployError(
      503,
      "GITHUB_TOKEN is not configured in Vercel Environment Variables.",
    );
  }

  const headers = getGitHubHeaders(token);
  const apiBase = `https://api.github.com/repos/${repo}`;

  // 1. Inspect PR state & safety checks
  const prRes = await fetch(`${apiBase}/pulls/${params.prNumber}`, {
    headers,
    cache: "no-store",
  });
  if (!prRes.ok) {
    const status = prRes.status === 404 ? 404 : 502;
    throw new MergeDeployError(
      status,
      `Failed to read PR #${params.prNumber} (${prRes.status}).`,
    );
  }

  const pr = (await prRes.json()) as {
    number: number;
    html_url: string;
    title: string;
    state: string;
    merged: boolean;
    mergeable: boolean | null;
    merge_commit_sha: string | null;
    head: { ref: string; sha: string; repo?: { full_name?: string } | null };
    base: { ref: string };
  };

  if (pr.base.ref !== baseBranch) {
    throw new MergeDeployError(
      409,
      `PR #${pr.number} targets "${pr.base.ref}" instead of "${baseBranch}".`,
    );
  }
  if (
    !pr.head.repo?.full_name ||
    pr.head.repo.full_name.toLowerCase() !== repo.toLowerCase()
  ) {
    throw new MergeDeployError(
      403,
      "Merging pull requests from external forks is not allowed.",
    );
  }
  if (params.expectedHeadRef && pr.head.ref !== params.expectedHeadRef) {
    throw new MergeDeployError(
      409,
      `PR #${pr.number} head branch "${pr.head.ref}" does not match expected branch "${params.expectedHeadRef}".`,
    );
  }

  let alreadyMerged = false;
  let mergeCommitSha: string | null = pr.merge_commit_sha;

  if (pr.merged) {
    alreadyMerged = true;
  } else {
    if (pr.state !== "open") {
      throw new MergeDeployError(
        409,
        `PR #${pr.number} is ${pr.state} and cannot be merged.`,
      );
    }
    if (pr.mergeable === false) {
      throw new MergeDeployError(
        409,
        `PR #${pr.number} has merge conflicts. Resolve them on GitHub before merging.`,
      );
    }

    // Check CI check-runs when the token has access
    const checksRes = await fetch(
      `${apiBase}/commits/${encodeURIComponent(pr.head.sha)}/check-runs`,
      { headers, cache: "no-store" },
    );
    if (checksRes.ok) {
      const checksData = (await checksRes.json()) as {
        check_runs?: Array<{
          name: string;
          status: string;
          conclusion: string | null;
        }>;
      };
      for (const run of checksData.check_runs ?? []) {
        if (run.status !== "completed") {
          throw new MergeDeployError(
            409,
            `CI check "${run.name}" is still ${run.status}. Wait for it to finish before merging.`,
          );
        }
        if (
          run.conclusion === "failure" ||
          run.conclusion === "timed_out" ||
          run.conclusion === "cancelled" ||
          run.conclusion === "action_required"
        ) {
          throw new MergeDeployError(
            409,
            `CI check "${run.name}" ended with "${run.conclusion}". Fix it before merging.`,
          );
        }
      }
    }

    // 2. Squash-merge PR pinned to the inspected head SHA
    const mergeRes = await fetch(`${apiBase}/pulls/${pr.number}/merge`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        merge_method: "squash",
        commit_title: `${pr.title} (#${pr.number})`,
        sha: pr.head.sha,
      }),
    });
    if (!mergeRes.ok) {
      const errBody = (await mergeRes.json().catch(() => null)) as {
        message?: string;
      } | null;
      throw new MergeDeployError(
        mergeRes.status === 405 || mergeRes.status === 409 ? 409 : 502,
        errBody?.message ||
          `GitHub failed to merge PR #${pr.number} (${mergeRes.status}).`,
      );
    }
    const mergeData = (await mergeRes.json()) as {
      merged?: boolean;
      sha?: string;
      message?: string;
    };
    if (!mergeData.merged) {
      throw new MergeDeployError(
        409,
        mergeData.message || `PR #${pr.number} was not merged.`,
      );
    }
    mergeCommitSha = mergeData.sha ?? null;
  }

  // 3. Trigger Vercel Deploy Hook (non-fatal if missing/failed after merge)
  const hookUrl = process.env.VERCEL_DEPLOY_HOOK_URL?.trim();
  if (!hookUrl) {
    return {
      merged: true,
      alreadyMerged,
      prNumber: pr.number,
      prUrl: pr.html_url,
      mergeCommitSha,
      deployTriggered: false,
      deployJobId: null,
      deployState: null,
      deployNote:
        "PR merged. Set VERCEL_DEPLOY_HOOK_URL in Vercel Environment Variables to trigger deployments automatically.",
    };
  }
  if (!hookUrl.startsWith(VERCEL_DEPLOY_HOOK_PREFIX)) {
    return {
      merged: true,
      alreadyMerged,
      prNumber: pr.number,
      prUrl: pr.html_url,
      mergeCommitSha,
      deployTriggered: false,
      deployJobId: null,
      deployState: null,
      deployNote:
        "PR merged, but VERCEL_DEPLOY_HOOK_URL must start with https://api.vercel.com/v1/integrations/deploy/.",
    };
  }

  try {
    const hookRes = await fetch(hookUrl, { method: "POST" });
    if (!hookRes.ok) {
      return {
        merged: true,
        alreadyMerged,
        prNumber: pr.number,
        prUrl: pr.html_url,
        mergeCommitSha,
        deployTriggered: false,
        deployJobId: null,
        deployState: null,
        deployNote: `PR merged, but the Vercel Deploy Hook returned HTTP ${hookRes.status}.`,
      };
    }
    const hookData = (await hookRes.json().catch(() => null)) as {
      job?: { id?: string; state?: string };
    } | null;
    return {
      merged: true,
      alreadyMerged,
      prNumber: pr.number,
      prUrl: pr.html_url,
      mergeCommitSha,
      deployTriggered: true,
      deployJobId: hookData?.job?.id ?? null,
      deployState: hookData?.job?.state ?? "PENDING",
    };
  } catch {
    return {
      merged: true,
      alreadyMerged,
      prNumber: pr.number,
      prUrl: pr.html_url,
      mergeCommitSha,
      deployTriggered: false,
      deployJobId: null,
      deployState: null,
      deployNote: "PR merged, but reaching the Vercel Deploy Hook failed.",
    };
  }
}

export interface PullRequestPreviewStatus {
  prNumber: number;
  state: "pending" | "ready" | "error" | "missing";
  previewUrl: string | null;
  inspectorUrl: string | null;
  description: string | null;
}

function sanitizeVercelPreviewUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const candidate = raw.startsWith("http") ? raw : `https://${raw}`;
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname.endsWith(".vercel.app")
    ) {
      return parsed.toString().replace(/\/$/, "");
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeVercelInspectorUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" && parsed.hostname === "vercel.com") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export async function getPullRequestPreviewStatus(
  prNumber: number,
): Promise<PullRequestPreviewStatus> {
  if (!Number.isInteger(prNumber) || prNumber <= 0) {
    throw new MergeDeployError(400, "A valid positive integer prNumber is required.");
  }

  const { token, repo } = getGitHubConfig();
  if (!token) {
    throw new MergeDeployError(
      503,
      "GITHUB_TOKEN is not configured in Vercel Environment Variables.",
    );
  }

  const headers = getGitHubHeaders(token);
  const apiBase = `https://api.github.com/repos/${repo}`;

  const prRes = await fetch(`${apiBase}/pulls/${prNumber}`, {
    headers,
    cache: "no-store",
  });
  if (!prRes.ok) {
    throw new MergeDeployError(
      prRes.status === 404 ? 404 : 502,
      `Failed to read PR #${prNumber} (${prRes.status}).`,
    );
  }
  const pr = (await prRes.json()) as { head: { sha: string } };

  const [statusRes, commentsRes] = await Promise.all([
    fetch(`${apiBase}/commits/${encodeURIComponent(pr.head.sha)}/status`, {
      headers,
      cache: "no-store",
    }),
    fetch(`${apiBase}/issues/${prNumber}/comments?per_page=30`, {
      headers,
      cache: "no-store",
    }),
  ]);

  let state: PullRequestPreviewStatus["state"] = "pending";
  let inspectorUrl: string | null = null;
  let description: string | null = null;
  let previewUrl: string | null = null;

  if (statusRes.ok) {
    const statusData = (await statusRes.json()) as {
      statuses?: Array<{
        context?: string;
        state?: string;
        target_url?: string;
        description?: string;
      }>;
    };
    const vercelStatus = statusData.statuses?.find(
      (s) => s.context === "Vercel",
    );
    if (vercelStatus) {
      inspectorUrl = sanitizeVercelInspectorUrl(vercelStatus.target_url);
      description = vercelStatus.description ?? null;
      if (vercelStatus.state === "success") {
        state = "ready";
      } else if (
        vercelStatus.state === "failure" ||
        vercelStatus.state === "error"
      ) {
        state = "error";
      } else {
        state = "pending";
      }
    } else {
      state = "missing";
    }
  }

  if (commentsRes.ok) {
    const comments = (await commentsRes.json()) as Array<{
      user?: { login?: string };
      body?: string;
    }>;
    const vercelComment = [...comments]
      .reverse()
      .find((c) => c.user?.login === "vercel[bot]" && typeof c.body === "string");
    if (vercelComment?.body) {
      // 1. Parse Vercel's embedded base64 metadata comment header when present
      const vcMatch = vercelComment.body.match(/^\[vc\]: #[^:]+:([A-Za-z0-9+/=]+)/);
      if (vcMatch) {
        try {
          const decoded = JSON.parse(
            Buffer.from(vcMatch[1], "base64").toString("utf-8"),
          ) as {
            projects?: Array<{
              previewUrl?: string;
              inspectorUrl?: string;
              nextCommitStatus?: string;
            }>;
          };
          const project = decoded.projects?.[0];
          previewUrl = sanitizeVercelPreviewUrl(project?.previewUrl);
          if (!inspectorUrl) {
            inspectorUrl = sanitizeVercelInspectorUrl(project?.inspectorUrl);
          }
          if (state === "missing" && project?.nextCommitStatus === "DEPLOYED") {
            state = "ready";
          }
        } catch {
          // Fall through to markdown link match
        }
      }
      // 2. Fallback: parse [Preview](https://*.vercel.app) link directly
      if (!previewUrl) {
        const previewMatch = vercelComment.body.match(
          /\[Preview\]\((https:\/\/[a-zA-Z0-9.-]+\.vercel\.app\/?)\)/,
        );
        previewUrl = sanitizeVercelPreviewUrl(previewMatch?.[1]);
      }
    }
  }

  return {
    prNumber,
    state,
    previewUrl,
    inspectorUrl,
    description,
  };
}
