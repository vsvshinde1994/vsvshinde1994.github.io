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

export interface ProposalResult {
  patch: PortfolioPatch;
  engine: "gemini" | "local-parser";
  model?: string;
}

const SYSTEM_PROMPT = `You are a structured Portfolio Content Sync Agent.
You ONLY edit portfolio CONTENT data stored in src/data/portfolio.ts (profile text, metrics, experience, projects, skills, education, footerNote).
You CANNOT modify React components, CSS, styling, layout, overlays, buttons, authentication, storage, voice features, or application code.

If the user's request asks to change UI, layout, styling, colors, overlays, buttons, modals, components, authentication/passphrase storage, features (e.g. voice mode), APIs, or code — DO NOT rewrite siteDescription or targetRoles to pretend the feature exists. Instead, return ONLY:
{
  "unsupported": true,
  "reason": "Short clear explanation that this agent only edits portfolio content in src/data/portfolio.ts, not UI or application code."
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
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (!apiKey) {
    const localPatch = parseLocalInstruction(instruction, currentPortfolio);
    if (!localPatch) {
      throw new Error(
        "GEMINI_API_KEY is not configured, and the instruction did not match the built-in local patterns. Add GEMINI_API_KEY in Vercel or try patterns like: 'Update my headline to ...', 'Update my Zscaler role to ...', 'Add skill X to Frontend Core', or 'Add project Title: description'.",
      );
    }
    return { patch: localPatch, engine: "local-parser" };
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Current portfolio JSON:\n${JSON.stringify(currentPortfolio)}\n\nRequested update:\n${instruction}`,
            },
          ],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Gemini API request failed (${response.status}): ${errText.slice(0, 240)}`,
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error("Gemini API returned an empty response.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error("Gemini API returned invalid JSON.");
  }

  if (
    parsed &&
    typeof parsed === "object" &&
    (parsed as Record<string, unknown>).unsupported === true
  ) {
    const reason = (parsed as Record<string, unknown>).reason;
    throw new Error(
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
    repo:
      process.env.GITHUB_REPO?.trim() || "vsvshinde1994/vsvshinde1994.github.io",
  };
}
