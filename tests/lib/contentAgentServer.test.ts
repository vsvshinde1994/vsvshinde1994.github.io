// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { portfolio as basePortfolio } from "@/data/portfolio";
import {
  getAgentServerStatus,
  getPullRequestPreviewStatus,
  isAllowedCodePath,
  MergeDeployError,
  mergePullRequestAndDeploy,
  OutOfContentScopeError,
  proposePortfolioPatch,
  verifyOwnerPassphrase,
} from "@/lib/contentAgentServer";

const ENV_KEYS = [
  "AGENT_PASSPHRASE",
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_FALLBACK_MODELS",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
  "GITHUB_BASE_BRANCH",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "SESSION_SECRET",
  "VERCEL_DEPLOY_HOOK_URL",
] as const;

describe("contentAgentServer", () => {
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  describe("verifyOwnerPassphrase", () => {
    it("handles unconfigured, missing, invalid, and valid passphrases", () => {
      expect(verifyOwnerPassphrase("anything")).toMatchObject({ ok: false, status: 503 });

      process.env.AGENT_PASSPHRASE = "secret-passphrase";
      expect(verifyOwnerPassphrase(null)).toMatchObject({ ok: false, status: 401 });
      expect(verifyOwnerPassphrase("wrong")).toMatchObject({ ok: false, status: 401 });
      expect(verifyOwnerPassphrase("  secret-passphrase  ")).toEqual({
        ok: true,
        status: 200,
      });
    });
  });

  describe("getAgentServerStatus", () => {
    it("reports feature readiness accurately based on environment variables", () => {
      expect(getAgentServerStatus()).toEqual({
        configured: false,
        authRequired: true,
        llmProvider: "fallback",
        githubReady: false,
        codeAgentReady: false,
        oauthReady: false,
        deployHookReady: false,
        repo: "vsvshinde1994/vsvshinde1994.github.io",
      });

      process.env.AGENT_PASSPHRASE = "pw";
      process.env.GEMINI_API_KEY = "gem-key";
      process.env.GITHUB_TOKEN = "gh-tok";
      process.env.GITHUB_CLIENT_ID = "id";
      process.env.GITHUB_CLIENT_SECRET = "sec";
      process.env.SESSION_SECRET = "sess";
      process.env.VERCEL_DEPLOY_HOOK_URL = "https://api.vercel.com/v1/integrations/deploy/abc";
      process.env.GITHUB_REPO = "owner/custom-repo";

      expect(getAgentServerStatus()).toEqual({
        configured: true,
        authRequired: true,
        llmProvider: "gemini",
        githubReady: true,
        codeAgentReady: true,
        oauthReady: true,
        deployHookReady: true,
        repo: "owner/custom-repo",
      });
    });
  });

  describe("isAllowedCodePath", () => {
    it("allows safe frontend files and blocks sensitive or traversal paths", () => {
      expect(isAllowedCodePath("src/components/Hero.tsx")).toBe(true);
      expect(isAllowedCodePath("src/app/page.tsx")).toBe(true);
      expect(isAllowedCodePath("src/app/event-loop/page.tsx")).toBe(true);
      expect(isAllowedCodePath("src/app/globals.css")).toBe(true);
      expect(isAllowedCodePath("src/data/portfolio.ts")).toBe(true);

      expect(isAllowedCodePath(".env.local")).toBe(false);
      expect(isAllowedCodePath(".github/workflows/deploy.yml")).toBe(false);
      expect(isAllowedCodePath("src/app/api/auth/me/route.ts")).toBe(false);
      expect(isAllowedCodePath("src/lib/contentAgentServer.ts")).toBe(false);
      expect(isAllowedCodePath("next.config.ts")).toBe(false);
      expect(isAllowedCodePath("package.json")).toBe(false);
      expect(isAllowedCodePath("../secret.ts")).toBe(false);
      expect(isAllowedCodePath("/etc/passwd")).toBe(false);
    });
  });

  describe("proposePortfolioPatch", () => {
    it("uses the local parser when GEMINI_API_KEY is unset", async () => {
      const result = await proposePortfolioPatch(
        "Update my headline to Principal Engineer",
        basePortfolio,
      );
      expect(result.engine).toBe("local-parser");
      expect(result.patch.operations[0]).toEqual({
        type: "update_profile",
        fields: { headline: "Principal Engineer" },
      });
    });

    it("falls back across Gemini models on retryable HTTP status", async () => {
      process.env.GEMINI_API_KEY = "test-key";
      process.env.GEMINI_MODEL = "model-a";
      process.env.GEMINI_FALLBACK_MODELS = "model-b";

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
        .mockResolvedValueOnce(
          Response.json({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        summary: "Update headline",
                        operations: [
                          { type: "update_profile", fields: { headline: "Staff UI" } },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        );
      vi.stubGlobal("fetch", fetchMock);

      const result = await proposePortfolioPatch("Make headline Staff UI", basePortfolio);
      expect(result.engine).toBe("gemini");
      expect(result.model).toBe("model-b");
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("throws OutOfContentScopeError when Gemini marks request unsupported", async () => {
      process.env.GEMINI_API_KEY = "test-key";
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          Response.json({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        unsupported: true,
                        reason: "This asks to change CSS colors.",
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        ),
      );

      await expect(
        proposePortfolioPatch("Make background red", basePortfolio),
      ).rejects.toBeInstanceOf(OutOfContentScopeError);
    });
  });

  describe("mergePullRequestAndDeploy", () => {
    it("rejects invalid PR numbers and missing GITHUB_TOKEN", async () => {
      await expect(mergePullRequestAndDeploy({ prNumber: 0 })).rejects.toThrow(
        MergeDeployError,
      );
      await expect(mergePullRequestAndDeploy({ prNumber: 42 })).rejects.toMatchObject({
        status: 503,
      });
    });

    it("blocks merging external forks and failing CI checks", async () => {
      process.env.GITHUB_TOKEN = "gh-tok";
      process.env.GITHUB_REPO = "owner/repo";

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          Response.json({
            number: 10,
            html_url: "https://github.com/owner/repo/pull/10",
            title: "Fork PR",
            state: "open",
            merged: false,
            mergeable: true,
            merge_commit_sha: null,
            head: { ref: "feat", sha: "abc", repo: { full_name: "evil/fork" } },
            base: { ref: "main" },
          }),
        ),
      );
      await expect(mergePullRequestAndDeploy({ prNumber: 10 })).rejects.toMatchObject({
        status: 403,
      });

      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce(
            Response.json({
              number: 11,
              html_url: "https://github.com/owner/repo/pull/11",
              title: "Failing CI PR",
              state: "open",
              merged: false,
              mergeable: true,
              merge_commit_sha: null,
              head: { ref: "feat", sha: "def", repo: { full_name: "owner/repo" } },
              base: { ref: "main" },
            }),
          )
          .mockResolvedValueOnce(
            Response.json({
              check_runs: [
                { name: "vitest", status: "completed", conclusion: "failure" },
              ],
            }),
          ),
      );
      await expect(mergePullRequestAndDeploy({ prNumber: 11 })).rejects.toMatchObject({
        status: 409,
      });
    });

    it("squash-merges a green PR and triggers the Vercel deploy hook", async () => {
      process.env.GITHUB_TOKEN = "gh-tok";
      process.env.GITHUB_REPO = "owner/repo";
      process.env.VERCEL_DEPLOY_HOOK_URL =
        "https://api.vercel.com/v1/integrations/deploy/prj_123/hook";

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            number: 12,
            html_url: "https://github.com/owner/repo/pull/12",
            title: "Green PR",
            state: "open",
            merged: false,
            mergeable: true,
            merge_commit_sha: null,
            head: {
              ref: "content-agent/update",
              sha: "sha123",
              repo: { full_name: "owner/repo" },
            },
            base: { ref: "main" },
          }),
        )
        .mockResolvedValueOnce(
          Response.json({
            check_runs: [
              { name: "build", status: "completed", conclusion: "success" },
            ],
          }),
        )
        .mockResolvedValueOnce(
          Response.json({ merged: true, sha: "merged-sha" }),
        )
        .mockResolvedValueOnce(
          Response.json({ job: { id: "job-1", state: "PENDING" } }),
        );
      vi.stubGlobal("fetch", fetchMock);

      const res = await mergePullRequestAndDeploy({
        prNumber: 12,
        expectedHeadRef: "content-agent/update",
      });

      expect(res).toEqual({
        merged: true,
        alreadyMerged: false,
        prNumber: 12,
        prUrl: "https://github.com/owner/repo/pull/12",
        mergeCommitSha: "merged-sha",
        deployTriggered: true,
        deployJobId: "job-1",
        deployState: "PENDING",
      });
      expect(fetchMock).toHaveBeenCalledTimes(4);
    });
  });

  describe("getPullRequestPreviewStatus", () => {
    it("decodes Vercel bot metadata comments and sanitizes untrusted URLs", async () => {
      process.env.GITHUB_TOKEN = "gh-tok";
      process.env.GITHUB_REPO = "owner/repo";

      const metadata = Buffer.from(
        JSON.stringify({
          projects: [
            {
              previewUrl: "https://my-preview.vercel.app/",
              inspectorUrl: "https://vercel.com/team/project/deploy123",
              nextCommitStatus: "DEPLOYED",
            },
          ],
        }),
      ).toString("base64");

      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
          .mockResolvedValueOnce(
            Response.json({
              statuses: [
                {
                  context: "Vercel",
                  state: "success",
                  target_url: "https://evil.example.com/phish",
                  description: "Deployment completed",
                },
              ],
            }),
          )
          .mockResolvedValueOnce(
            Response.json([
              {
                user: { login: "vercel[bot]" },
                body: `[vc]: #hdr:${metadata}\nPreview ready`,
              },
            ]),
          ),
      );

      const status = await getPullRequestPreviewStatus(7);
      expect(status).toEqual({
        prNumber: 7,
        state: "ready",
        previewUrl: "https://my-preview.vercel.app",
        inspectorUrl: "https://vercel.com/team/project/deploy123",
        description: "Deployment completed",
      });
    });
  });
});
