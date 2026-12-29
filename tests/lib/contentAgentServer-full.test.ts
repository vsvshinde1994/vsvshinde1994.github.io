// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { portfolio as basePortfolio } from "@/data/portfolio";
import {
  createMultiFilePullRequest,
  createPortfolioPullRequest,
  getPullRequestPreviewStatus,
  mergePullRequestAndDeploy,
  OutOfContentScopeError,
  proposeCodeEdit,
  proposePortfolioPatch,
} from "@/lib/contentAgentServer";

const ENV_KEYS = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL",
  "GEMINI_FALLBACK_MODELS",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
  "GITHUB_BASE_BRANCH",
  "VERCEL_DEPLOY_HOOK_URL",
] as const;

function geminiJson(obj: unknown) {
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify(obj) }] } }],
  });
}

describe("contentAgentServer comprehensive coverage", () => {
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

  it("handles local parser miss, invalid Gemini patch, non-retryable HTTP error, network error, empty response, invalid JSON, and default OutOfContentScopeError", async () => {
    await expect(proposePortfolioPatch("do magic", basePortfolio)).rejects.toThrow(
      /GEMINI_API_KEY is not configured/,
    );

    process.env.GEMINI_API_KEY = "key";
    process.env.GEMINI_MODEL = "m1";
    process.env.GEMINI_FALLBACK_MODELS = "m2";

    // Default unsupported reason
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(geminiJson({ unsupported: true })));
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toBeInstanceOf(
      OutOfContentScopeError,
    );

    // Invalid patch structure
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(geminiJson({ wrong: true })));
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toThrow(
      /unsupported patch structure/i,
    );

    // Non-retryable 400 error
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(new Response("bad req", { status: 400 })),
    );
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toThrow(/400/);

    // Non-retryable 400 with unreadable body
    delete process.env.GEMINI_FALLBACK_MODELS;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: () => Promise.reject(new Error("no body")),
      }),
    );
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toThrow(/400/);

    // Network error + non-Error rejection + empty response + invalid JSON exhausting all models
    process.env.GEMINI_FALLBACK_MODELS = "m2";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockRejectedValueOnce(new Error("offline"))
        .mockRejectedValueOnce("raw-err"),
    );
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toThrow(
      /All Gemini models are currently unavailable/,
    );

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ candidates: [] }))
        .mockResolvedValueOnce(
          Response.json({ candidates: [{ content: { parts: [{ text: "{bad" }] } }] }),
        ),
    );
    await expect(proposePortfolioPatch("x", basePortfolio)).rejects.toThrow(
      /All Gemini models are currently unavailable/,
    );

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce({
          ok: false,
          status: 503,
          text: () => Promise.reject(new Error("no text")),
        })
        .mockResolvedValueOnce(geminiJson({ summary: "ok", operations: [] })),
    );
    await expect(proposePortfolioPatch("x", basePortfolio)).resolves.toMatchObject({
      engine: "gemini",
      model: "m2",
    });
  });

  it("covers createPortfolioPullRequest success (with/without warnings) and every GitHub failure step", async () => {
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "s", warningsCount: 0 }),
    ).rejects.toThrow(/GITHUB_TOKEN/);

    process.env.GITHUB_TOKEN = "tok";
    process.env.GITHUB_REPO = "o/r";

    // 1. Fail reading base ref
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "s", warningsCount: 0 }),
    ).rejects.toThrow(/base branch/);

    // 2. Fail reading target file
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(new Response("", { status: 404 })),
    );
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "s", warningsCount: 0 }),
    ).rejects.toThrow(/src\/data\/portfolio\.ts/);

    // 3. Fail creating branch (including rejected text())
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({ sha: "fsha" }))
        .mockResolvedValueOnce({
          ok: false,
          status: 422,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "!!!", warningsCount: 0 }),
    ).rejects.toThrow(/Failed to create branch/);

    // 4. Fail committing file
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({ sha: "fsha" }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "Sum", warningsCount: 0 }),
    ).rejects.toThrow(/Failed to commit/);

    // 5. Fail opening PR
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({ sha: "fsha" }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json({ commit: { sha: "csha" } }))
        .mockResolvedValueOnce({
          ok: false,
          status: 422,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createPortfolioPullRequest({ updatedSource: "x", summary: "Sum", warningsCount: 0 }),
    ).rejects.toThrow(/Failed to open pull request/);

    // 6. Success with warningsCount > 0
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({ sha: "fsha" }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json({ commit: { sha: "csha" } }))
        .mockResolvedValueOnce(
          Response.json({ html_url: "https://github.com/o/r/pull/5", number: 5 }),
        ),
    );
    await expect(
      createPortfolioPullRequest({
        updatedSource: "export const portfolio = {};",
        summary: "Test update",
        warningsCount: 2,
      }),
    ).resolves.toMatchObject({ prNumber: 5, commitSha: "csha" });
  });

  it("covers proposeCodeEdit success (existing + new file) and all guardrails", async () => {
    await expect(proposeCodeEdit("glow")).rejects.toThrow(/GITHUB_TOKEN/);

    process.env.GITHUB_TOKEN = "tok";
    process.env.GITHUB_REPO = "o/r";
    process.env.GEMINI_API_KEY = "gem";

    // Tree fetch succeeds, missing GEMINI_API_KEY hits callGeminiJson guard
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ tree: [{ path: "src/components/Hero.tsx", type: "blob" }] })));
    delete process.env.GEMINI_API_KEY;
    await expect(proposeCodeEdit("glow")).rejects.toThrow(/GEMINI_API_KEY is not configured/);
    process.env.GEMINI_API_KEY = "gem";

    // Tree fetch failure
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    await expect(proposeCodeEdit("glow")).rejects.toThrow(/list repository files/);

    // Empty editable files
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({})));
    await expect(proposeCodeEdit("glow")).rejects.toThrow(/No allow-listed UI files/);

    const treeResp = () =>
      Response.json({
        tree: [
          { path: "src/components/Hero.tsx", type: "blob" },
          { path: ".env.local", type: "blob" },
        ],
      });

    // Selection unsupported (with and without reason)
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(treeResp())
        .mockResolvedValueOnce(geminiJson({ unsupported: true })),
    );
    await expect(proposeCodeEdit("touch env")).rejects.toThrow(/safe UI scope/);

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(treeResp())
        .mockResolvedValueOnce(geminiJson({ unsupported: true, reason: "Denied!" })),
    );
    await expect(proposeCodeEdit("touch env")).rejects.toThrow(/Denied!/);

    // Selection yields no valid paths
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(treeResp())
        .mockResolvedValueOnce(geminiJson({ files: [".env.local", 42] })),
    );
    await expect(proposeCodeEdit("x")).rejects.toThrow(/Could not identify/);

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(treeResp())
        .mockResolvedValueOnce(geminiJson({})),
    );
    await expect(proposeCodeEdit("x")).rejects.toThrow(/Could not identify/);

    // File read failure
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(treeResp())
        .mockResolvedValueOnce(geminiJson({ files: ["src/components/Hero.tsx"] }))
        .mockResolvedValueOnce(new Response("", { status: 500 })),
    );
    await expect(proposeCodeEdit("x")).rejects.toThrow(/Failed to read/);

    // Edit unsupported / no files / disallowed / empty / oversized / non-object item
    const runEditWith = async (editPayload: unknown, existingContent = true) => {
      vi.stubGlobal(
        "fetch",
        vi
          .fn()
          .mockResolvedValueOnce(treeResp())
          .mockResolvedValueOnce(
            geminiJson({
              files: ["src/components/Hero.tsx", "src/components/NewBadge.tsx"],
            }),
          )
          .mockResolvedValueOnce(
            existingContent
              ? Response.json({
                  content: Buffer.from("export const A = 1;", "utf-8").toString("base64"),
                })
              : Response.json({}),
          )
          .mockResolvedValueOnce(new Response("", { status: 404 }))
          .mockResolvedValueOnce(geminiJson(editPayload)),
      );
      return proposeCodeEdit("edit hero");
    };

    await expect(runEditWith({ unsupported: true })).rejects.toThrow(/safety rules/);
    await expect(runEditWith({ unsupported: true, reason: "Blocked" })).rejects.toThrow(
      /Blocked/,
    );
    await expect(runEditWith({ files: [] })).rejects.toThrow(/did not return any file edits/);
    await expect(
      runEditWith({ files: [{ path: ".env", content: "SECRET=1" }] }),
    ).rejects.toThrow(/Blocked disallowed/);
    await expect(
      runEditWith({ files: [{ path: "src/components/Hero.tsx", content: "   " }] }),
    ).rejects.toThrow(/empty content/);
    await expect(
      runEditWith({
        files: [
          { path: "src/components/Hero.tsx", content: "x".repeat(125_000) },
        ],
      }),
    ).rejects.toThrow(/too large/);
    await expect(runEditWith({ files: [null] })).rejects.toThrow(/No valid file edits/);
    await expect(runEditWith({ files: [{ path: 123, content: 456 }] })).rejects.toThrow(
      /Blocked disallowed/,
    );

    // Success covering missing orig content, new file, unknown file (orig === undefined), fallback summary/explanation
    const success = await runEditWith(
      {
        files: [
          { path: "src/components/Extra.tsx", content: "export const C = 1;" },
          { path: "src/components/Hero.tsx", content: "export const A = 2;" },
          { path: "src/components/NewBadge.tsx", content: "export const B = 1;" },
        ],
      },
      false,
    );
    expect(success.files).toHaveLength(3);
    expect(success.files[0].originalContent).toBe("");
    expect(success.files[0].exists).toBe(false);
    expect(success.files[1].originalContent).toBe("");
    expect(success.files[2].exists).toBe(false);

    // Also hit trimmed summary + explanation branch
    const named = await runEditWith({
      summary: "Custom PR title",
      explanation: "Updated Hero component",
      files: [{ path: "src/components/Hero.tsx", content: "export const A = 3;" }],
    });
    expect(named.summary).toBe("Custom PR title");
    expect(named.explanation).toBe("Updated Hero component");
  });

  it("covers createMultiFilePullRequest success and error paths", async () => {
    await expect(
      createMultiFilePullRequest({ summary: "s", explanation: "", files: [] }),
    ).rejects.toThrow(/GITHUB_TOKEN/);

    process.env.GITHUB_TOKEN = "tok";
    process.env.GITHUB_REPO = "o/r";

    await expect(
      createMultiFilePullRequest({
        summary: "s",
        explanation: "",
        files: [{ path: "package.json", content: "{}" }],
      }),
    ).rejects.toThrow(/Blocked disallowed/);

    // Fail base SHA
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    await expect(
      createMultiFilePullRequest({
        summary: "s",
        explanation: "",
        files: [{ path: "src/components/Hero.tsx", content: "x" }],
      }),
    ).rejects.toThrow(/base branch/);

    // Fail branch creation
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce({
          ok: false,
          status: 422,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createMultiFilePullRequest({
        summary: "!!!",
        explanation: "",
        files: [{ path: "src/components/Hero.tsx", content: "x" }],
      }),
    ).rejects.toThrow(/Failed to create branch/);

    // Fail commit
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json({ sha: "old-sha" }))
        .mockResolvedValueOnce({
          ok: false,
          status: 500,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createMultiFilePullRequest({
        summary: "s",
        explanation: "",
        files: [{ path: "src/components/Hero.tsx", content: "x" }],
      }),
    ).rejects.toThrow(/Failed to commit/);

    // Fail PR creation
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(new Response("", { status: 404 }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce({
          ok: false,
          status: 422,
          text: () => Promise.reject(new Error("x")),
        }),
    );
    await expect(
      createMultiFilePullRequest({
        summary: "s",
        explanation: "",
        files: [{ path: "src/components/Hero.tsx", content: "x" }],
      }),
    ).rejects.toThrow(/Failed to open pull request/);

    // Success with both existing + new file and explanation text
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ object: { sha: "base" } }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(Response.json({ sha: "existing-sha" }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(new Response("", { status: 404 }))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(
          Response.json({ html_url: "https://github.com/o/r/pull/88", number: 88 }),
        ),
    );
    await expect(
      createMultiFilePullRequest({
        summary: "UI tweak",
        explanation: "Added badge",
        files: [
          { path: "src/components/Hero.tsx", content: "a" },
          { path: "src/components/Badge.tsx", content: "b" },
        ],
      }),
    ).resolves.toMatchObject({ prNumber: 88, filesChanged: ["src/components/Hero.tsx", "src/components/Badge.tsx"] });
  });

  it("covers all remaining mergePullRequestAndDeploy branches", async () => {
    process.env.GITHUB_TOKEN = "tok";
    process.env.GITHUB_REPO = "o/r";

    const makePr = (overrides: Record<string, unknown> = {}) => ({
      number: 20,
      html_url: "https://github.com/o/r/pull/20",
      title: "PR",
      state: "open",
      merged: false,
      mergeable: true,
      merge_commit_sha: null,
      head: { ref: "feat", sha: "sha1", repo: { full_name: "o/r" } },
      base: { ref: "main" },
      ...overrides,
    });

    // PR read 404 and 500
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 404 })));
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 404 });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 502 });

    // Wrong base branch
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(makePr({ base: { ref: "dev" } }))));
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    // Expected head ref mismatch
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(makePr())));
    await expect(
      mergePullRequestAndDeploy({ prNumber: 20, expectedHeadRef: "other" }),
    ).rejects.toMatchObject({ status: 409 });

    // Closed PR
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(makePr({ state: "closed" }))));
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    // Merge conflicts
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json(makePr({ mergeable: false }))));
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    // Pending CI check
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(
          Response.json({ check_runs: [{ name: "ci", status: "in_progress", conclusion: null }] }),
        ),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    // Merge API failures (405, 500, and merged: false) + check_runs missing field
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(new Response("nope", { status: 405 })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(new Response("", { status: 403 }))
        .mockResolvedValueOnce(Response.json({ message: "server err" }, { status: 500 })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 502 });

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(Response.json({ check_runs: [] }))
        .mockResolvedValueOnce(Response.json({ merged: false })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(Response.json({ check_runs: [] }))
        .mockResolvedValueOnce(Response.json({ merged: false, message: "blocked" })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).rejects.toMatchObject({ status: 409 });

    // Already merged + missing deploy hook URL
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(Response.json(makePr({ merged: true, merge_commit_sha: "msha" }))),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).resolves.toMatchObject({
      alreadyMerged: true,
      deployTriggered: false,
    });

    // Invalid deploy hook prefix
    process.env.VERCEL_DEPLOY_HOOK_URL = "https://evil.example.com/hook";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(Response.json(makePr({ merged: true }))),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).resolves.toMatchObject({
      deployTriggered: false,
      deployNote: expect.stringContaining("must start with"),
    });

    // Deploy hook HTTP error
    process.env.VERCEL_DEPLOY_HOOK_URL = "https://api.vercel.com/v1/integrations/deploy/abc";
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr({ merged: true })))
        .mockResolvedValueOnce(new Response("", { status: 500 })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).resolves.toMatchObject({
      deployTriggered: false,
      deployNote: expect.stringContaining("HTTP 500"),
    });

    // Deploy hook network failure
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr({ merged: true })))
        .mockRejectedValueOnce(new Error("timeout")),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).resolves.toMatchObject({
      deployTriggered: false,
      deployNote: expect.stringContaining("reaching the Vercel Deploy Hook failed"),
    });

    // Deploy hook returns unreadable JSON body (fallback PENDING state & null job id)
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json(makePr()))
        .mockResolvedValueOnce(Response.json({ check_runs: [] }))
        .mockResolvedValueOnce(Response.json({ merged: true }))
        .mockResolvedValueOnce(new Response("not json", { status: 200 })),
    );
    await expect(mergePullRequestAndDeploy({ prNumber: 20 })).resolves.toMatchObject({
      deployTriggered: true,
      deployJobId: null,
      deployState: "PENDING",
      mergeCommitSha: null,
    });
  });

  it("covers all remaining getPullRequestPreviewStatus branches", async () => {
    await expect(getPullRequestPreviewStatus(0)).rejects.toMatchObject({ status: 400 });
    await expect(getPullRequestPreviewStatus(5)).rejects.toMatchObject({ status: 503 });

    process.env.GITHUB_TOKEN = "tok";
    process.env.GITHUB_REPO = "o/r";

    // PR read 404 / 500
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 404 })));
    await expect(getPullRequestPreviewStatus(5)).rejects.toMatchObject({ status: 404 });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("", { status: 500 })));
    await expect(getPullRequestPreviewStatus(5)).rejects.toMatchObject({ status: 502 });

    // Vercel error status + invalid/non-http preview metadata fallback to markdown link
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
        .mockResolvedValueOnce(
          Response.json({
            statuses: [
              { context: "Vercel", state: "failure", target_url: "not-a-url" },
            ],
          }),
        )
        .mockResolvedValueOnce(
          Response.json([
            {
              user: { login: "vercel[bot]" },
              body: "[vc]: #bad:!!!notjson\n[Preview](https://fallback.vercel.app/)",
            },
          ]),
        ),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toEqual({
      prNumber: 5,
      state: "error",
      previewUrl: "https://fallback.vercel.app",
      inspectorUrl: null,
      description: null,
    });

    // Pending status + failed status/comments fetches
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
        .mockResolvedValueOnce(
          Response.json({ statuses: [{ context: "Vercel", state: "pending" }] }),
        )
        .mockResolvedValueOnce(new Response("", { status: 500 })),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toMatchObject({ state: "pending" });

    // Missing Vercel status + deployed metadata comment with host without protocol & invalid URL
    const meta = Buffer.from(
      JSON.stringify({
        projects: [
          {
            previewUrl: "preview-no-proto.vercel.app",
            inspectorUrl: "https://vercel.com/t/p/1",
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
        .mockResolvedValueOnce(Response.json({}))
        .mockResolvedValueOnce(
          Response.json([{ user: { login: "vercel[bot]" }, body: `[vc]: #x:${meta}` }]),
        ),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toEqual({
      prNumber: 5,
      state: "ready",
      previewUrl: "https://preview-no-proto.vercel.app",
      inspectorUrl: "https://vercel.com/t/p/1",
      description: null,
    });

    // Bad statusRes + non-vercel URL in preview metadata + malformed inspectorUrl
    const badMeta = Buffer.from(
      JSON.stringify({ projects: [{ previewUrl: "http://[::1", inspectorUrl: "http://[::1" }] }),
    ).toString("base64");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
        .mockResolvedValueOnce(new Response("", { status: 500 }))
        .mockResolvedValueOnce(
          Response.json([{ user: { login: "vercel[bot]" }, body: `[vc]: #x:${badMeta}` }]),
        ),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toMatchObject({
      state: "pending",
      previewUrl: null,
      inspectorUrl: null,
    });

    // Also hit valid metadata with already-set inspectorUrl and non-DEPLOYED status
    const okMeta = Buffer.from(
      JSON.stringify({
        projects: [{ previewUrl: "https://ok.vercel.app", inspectorUrl: "https://vercel.com/a/b/c", nextCommitStatus: "BUILDING" }],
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
              { context: "Vercel", state: "success", target_url: "https://vercel.com/already/set" },
            ],
          }),
        )
        .mockResolvedValueOnce(
          Response.json([
            { user: { login: "other-bot" }, body: "ignored" },
            { user: { login: "vercel[bot]" }, body: `[vc]: #x:${okMeta}` },
          ]),
        ),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toMatchObject({
      state: "ready",
      previewUrl: "https://ok.vercel.app",
      inspectorUrl: "https://vercel.com/already/set",
    });

    // Non-matching vercel.com inspectorUrl AND non-vercel.app previewUrl returning null directly (without catch)
    const badHostMeta = Buffer.from(
      JSON.stringify({ projects: [{ previewUrl: "https://evil.example.com/a", inspectorUrl: "https://evil.example.com/x" }] }),
    ).toString("base64");
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
        .mockResolvedValueOnce(Response.json({ statuses: [] }))
        .mockResolvedValueOnce(
          Response.json([{ user: { login: "vercel[bot]" }, body: `[vc]: #x:${badHostMeta}` }]),
        ),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toMatchObject({
      state: "missing",
      inspectorUrl: null,
    });

    // No vercel[bot] comment at all
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ head: { sha: "abc" } }))
        .mockResolvedValueOnce(Response.json({ statuses: [] }))
        .mockResolvedValueOnce(Response.json([])),
    );
    await expect(getPullRequestPreviewStatus(5)).resolves.toMatchObject({
      state: "missing",
      previewUrl: null,
    });
  });
});
