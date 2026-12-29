// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as statusGet, OPTIONS as statusOptions } from "@/app/api/content-agent/status/route";
import { POST as proposePost, OPTIONS as proposeOptions } from "@/app/api/content-agent/propose/route";
import { POST as applyPost, OPTIONS as applyOptions } from "@/app/api/content-agent/apply/route";
import { POST as codeProposePost, OPTIONS as codeProposeOptions } from "@/app/api/content-agent/code-propose/route";
import { POST as codeApplyPost, OPTIONS as codeApplyOptions } from "@/app/api/content-agent/code-apply/route";
import { POST as mergeDeployPost } from "@/app/api/content-agent/merge-deploy/route";
import { GET as prPreviewGet, OPTIONS as prPreviewOptions } from "@/app/api/content-agent/pr-preview/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as githubAuthGet } from "@/app/api/auth/github/route";
import { GET as callbackGet } from "@/app/api/auth/callback/route";
import { portfolio as basePortfolio } from "@/data/portfolio";
import {
  createOAuthState,
  createSignedSession,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/contentAgentAuth";
import * as serverLib from "@/lib/contentAgentServer";

const ENV_KEYS = [
  "AGENT_PASSPHRASE",
  "GEMINI_API_KEY",
  "GITHUB_TOKEN",
  "GITHUB_REPO",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "SESSION_SECRET",
  "ALLOWED_GITHUB_LOGIN",
  "VERCEL_DEPLOY_HOOK_URL",
] as const;

describe("App Router API route handlers", () => {
  const savedEnv: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
  });

  it("handles OPTIONS CORS preflights for all agent routes", async () => {
    const trusted = { method: "OPTIONS", headers: { origin: "https://vsvshinde1994.github.io" } };
    const untrusted = { method: "OPTIONS", headers: { origin: "https://evil.example.com" } };

    for (const [handler, path] of [
      [statusOptions, "status"],
      [proposeOptions, "propose"],
      [applyOptions, "apply"],
      [codeProposeOptions, "code-propose"],
      [codeApplyOptions, "code-apply"],
      [prPreviewOptions, "pr-preview"],
    ] as const) {
      const ok = await handler(new Request(`http://localhost:3000/api/content-agent/${path}`, trusted));
      expect(ok.status).toBe(204);
      expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://vsvshinde1994.github.io");

      const denied = await handler(new Request(`http://localhost:3000/api/content-agent/${path}`, untrusted));
      expect(denied.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });

  it("handles GET /api/content-agent/status", async () => {
    const res = await statusGet(
      new Request("http://localhost:3000/api/content-agent/status", {
        headers: { origin: "https://untrusted.example.com" },
      }),
    );
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toMatchObject({
      configured: false,
      llmProvider: "fallback",
      githubReady: false,
    });
  });

  it("covers all branches of POST /api/content-agent/propose", async () => {
    process.env.AGENT_PASSPHRASE = "pw";

    const unauthorized = await proposePost(
      new Request("http://localhost:3000/api/content-agent/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instruction: "Update my headline to New" }),
      }),
    );
    expect(unauthorized.status).toBe(401);

    const invalidJson = await proposePost(
      new Request("http://localhost:3000/api/content-agent/propose", {
        method: "POST",
        headers: { "x-agent-passphrase": "pw" },
        body: "{bad",
      }),
    );
    expect(invalidJson.status).toBe(400);

    // Default currentPortfolio fallback + valid origin header
    const ok = await proposePost(
      new Request("http://localhost:3000/api/content-agent/propose", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agent-passphrase": "pw",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({ instruction: "Update my headline to Principal Architect" }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:3000");

    // OutOfContentScopeError -> 422 with code
    vi.spyOn(serverLib, "proposePortfolioPatch").mockRejectedValueOnce(
      new serverLib.OutOfContentScopeError("UI change"),
    );
    const outOfScope = await proposePost(
      new Request("http://localhost:3000/api/content-agent/propose", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({ instruction: "Change color", currentPortfolio: basePortfolio }),
      }),
    );
    expect(outOfScope.status).toBe(422);
    await expect(outOfScope.json()).resolves.toMatchObject({ code: "OUT_OF_CONTENT_SCOPE" });

    // Error & non-Error rejections -> 422
    vi.spyOn(serverLib, "proposePortfolioPatch").mockRejectedValueOnce(new Error("Boom"));
    expect(
      (
        await proposePost(
          new Request("http://localhost:3000/api/content-agent/propose", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({ instruction: "x" }),
          }),
        )
      ).status,
    ).toBe(422);

    vi.spyOn(serverLib, "proposePortfolioPatch").mockRejectedValueOnce("non-error");
    expect(
      await (
        await proposePost(
          new Request("http://localhost:3000/api/content-agent/propose", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({ instruction: "x" }),
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to propose update." });
  });

  it("covers all branches of POST /api/content-agent/apply", async () => {
    process.env.AGENT_PASSPHRASE = "pw";

    expect(
      (
        await applyPost(
          new Request("http://localhost:3000/api/content-agent/apply", { method: "POST" }),
        )
      ).status,
    ).toBe(401);

    const badPayload = await applyPost(
      new Request("http://localhost:3000/api/content-agent/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: "{bad",
      }),
    );
    expect(badPayload.status).toBe(400);

    const conflict = await applyPost(
      new Request("http://localhost:3000/api/content-agent/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          patch: {
            summary: "Bad dates",
            operations: [
              {
                type: "add_experience",
                item: {
                  company: "Bad",
                  role: "Dev",
                  period: "08/2024 - 01/2020",
                  location: "Pune",
                  highlights: [],
                  tags: [],
                },
              },
            ],
          },
          currentPortfolio: basePortfolio,
        }),
      }),
    );
    expect(conflict.status).toBe(409);

    vi.spyOn(serverLib, "createPortfolioPullRequest").mockResolvedValueOnce({
      prUrl: "https://github.com/o/r/pull/1",
      prNumber: 1,
      branch: "content-agent/test",
      commitSha: "sha1",
    });
    const ok = await applyPost(
      new Request("http://localhost:3000/api/content-agent/apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agent-passphrase": "pw",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          patch: {
            summary: "Update headline",
            operations: [{ type: "update_profile", fields: { headline: "Staff" } }],
          },
        }),
      }),
    );
    expect(ok.status).toBe(200);

    vi.spyOn(serverLib, "createPortfolioPullRequest").mockRejectedValueOnce(
      new Error("GH down"),
    );
    expect(
      (
        await applyPost(
          new Request("http://localhost:3000/api/content-agent/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({
              patch: { summary: "ok", operations: [] },
              currentPortfolio: {
                ...basePortfolio,
                projects: [
                  { ...basePortfolio.projects[0], githubUrl: "https://github.com/vsvshinde1994" },
                  ...basePortfolio.projects.slice(1),
                ],
              },
            }),
          }),
        )
      ).status,
    ).toBe(500);

    vi.spyOn(serverLib, "createPortfolioPullRequest").mockRejectedValueOnce("raw");
    expect(
      await (
        await applyPost(
          new Request("http://localhost:3000/api/content-agent/apply", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({ patch: { summary: "ok", operations: [] } }),
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to create pull request." });
  });

  it("covers all branches of POST /api/content-agent/code-propose", async () => {
    process.env.AGENT_PASSPHRASE = "pw";

    expect(
      (
        await codeProposePost(
          new Request("http://localhost:3000/api/content-agent/code-propose", {
            method: "POST",
          }),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await codeProposePost(
          new Request("http://localhost:3000/api/content-agent/code-propose", {
            method: "POST",
            headers: { "x-agent-passphrase": "pw" },
            body: "{bad",
          }),
        )
      ).status,
    ).toBe(400);

    vi.spyOn(serverLib, "proposeCodeEdit").mockResolvedValueOnce({
      summary: "Polish Hero",
      explanation: "Tightened copy",
      files: [],
      model: "gemini-3.5-flash-lite",
    });
    const ok = await codeProposePost(
      new Request("http://localhost:3000/api/content-agent/code-propose", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agent-passphrase": "pw",
          origin: "http://127.0.0.1:3000",
        },
        body: JSON.stringify({ instruction: "Polish Hero" }),
      }),
    );
    expect(ok.status).toBe(200);

    vi.spyOn(serverLib, "proposeCodeEdit").mockRejectedValueOnce(new Error("Nope"));
    expect(
      (
        await codeProposePost(
          new Request("http://localhost:3000/api/content-agent/code-propose", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({ instruction: "Nope" }),
          }),
        )
      ).status,
    ).toBe(422);

    vi.spyOn(serverLib, "proposeCodeEdit").mockRejectedValueOnce("raw");
    expect(
      await (
        await codeProposePost(
          new Request("http://localhost:3000/api/content-agent/code-propose", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({ instruction: "Nope" }),
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to propose code change." });
  });

  it("covers all branches of POST /api/content-agent/code-apply", async () => {
    process.env.AGENT_PASSPHRASE = "pw";

    expect(
      (
        await codeApplyPost(
          new Request("http://localhost:3000/api/content-agent/code-apply", {
            method: "POST",
          }),
        )
      ).status,
    ).toBe(401);

    const missing = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "x-agent-passphrase": "pw" },
        body: "{bad",
      }),
    );
    expect(missing.status).toBe(400);

    const disallowed = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          summary: "Evil",
          files: [{ path: ".env.local", content: "SECRET=1" }],
        }),
      }),
    );
    expect(disallowed.status).toBe(400);

    const emptyContent = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          summary: "Empty",
          files: [{ path: "src/components/Hero.tsx", content: "   " }],
        }),
      }),
    );
    expect(emptyContent.status).toBe(400);

    const noValid = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          summary: "None",
          files: [null],
        }),
      }),
    );
    expect(noValid.status).toBe(400);

    const nonStringPath = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          summary: "Bad path type",
          files: [{ path: 123, content: "x" }],
        }),
      }),
    );
    expect(nonStringPath.status).toBe(400);

    const ok = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-agent-passphrase": "pw",
          origin: "http://localhost:3000",
        },
        body: JSON.stringify({
          summary: "Hero tweak",
          explanation: "Minor edit",
          files: [
            { path: "src/components/Hero.tsx", updatedContent: "export const A = 1;" },
            { path: "src/components/Header.tsx", content: "export const B = 2;" },
            { path: "src/components/ThemeToggle.tsx", bad: true },
          ],
        }),
      }),
    );
    expect(ok.status).toBe(400);

    vi.spyOn(serverLib, "createMultiFilePullRequest").mockResolvedValueOnce({
      prUrl: "https://github.com/o/r/pull/2",
      prNumber: 2,
      branch: "code-agent/x",
      filesChanged: ["src/components/Hero.tsx"],
    });
    const ok2 = await codeApplyPost(
      new Request("http://localhost:3000/api/content-agent/code-apply", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
        body: JSON.stringify({
          summary: "Hero tweak",
          explanation: "Minor edit",
          files: [
            { path: "src/components/Hero.tsx", updatedContent: "export const A = 1;" },
            { path: "src/components/Header.tsx", content: "export const B = 2;" },
          ],
        }),
      }),
    );
    expect(ok2.status).toBe(200);

    vi.spyOn(serverLib, "createMultiFilePullRequest").mockRejectedValueOnce(new Error("fail"));
    expect(
      (
        await codeApplyPost(
          new Request("http://localhost:3000/api/content-agent/code-apply", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({
              summary: "x",
              files: [{ path: "src/components/Hero.tsx", content: "ok" }],
            }),
          }),
        )
      ).status,
    ).toBe(500);

    vi.spyOn(serverLib, "createMultiFilePullRequest").mockRejectedValueOnce("raw");
    expect(
      await (
        await codeApplyPost(
          new Request("http://localhost:3000/api/content-agent/code-apply", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-agent-passphrase": "pw" },
            body: JSON.stringify({
              summary: "x",
              files: [{ path: "src/components/Hero.tsx", content: "ok" }],
            }),
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to open code PR." });
  });

  it("covers all branches of POST /api/content-agent/merge-deploy", async () => {
    const crossOrigin = await mergeDeployPost(
      new Request("http://localhost:3000/api/content-agent/merge-deploy", {
        method: "POST",
        headers: { origin: "https://evil.example.com" },
      }),
    );
    expect(crossOrigin.status).toBe(403);

    const unconfigured = await mergeDeployPost(
      new Request("http://localhost:3000/api/content-agent/merge-deploy", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
    );
    expect(unconfigured.status).toBe(503);

    process.env.GITHUB_CLIENT_ID = "id";
    process.env.GITHUB_CLIENT_SECRET = "sec";
    process.env.SESSION_SECRET = "sess";

    expect(
      (
        await mergeDeployPost(
          new Request("http://localhost:3000/api/content-agent/merge-deploy", {
            method: "POST",
          }),
        )
      ).status,
    ).toBe(401);

    const cookie = `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      createSignedSession("vsvshinde1994")!,
    )}`;

    expect(
      (
        await mergeDeployPost(
          new Request("http://localhost:3000/api/content-agent/merge-deploy", {
            method: "POST",
            headers: { cookie },
            body: "{bad",
          }),
        )
      ).status,
    ).toBe(400);

    vi.spyOn(serverLib, "mergePullRequestAndDeploy").mockResolvedValueOnce({
      merged: true,
      alreadyMerged: false,
      prNumber: 7,
      prUrl: "https://github.com/o/r/pull/7",
      mergeCommitSha: "abc",
      deployTriggered: true,
      deployJobId: "j1",
      deployState: "PENDING",
    });
    const ok = await mergeDeployPost(
      new Request("http://localhost:3000/api/content-agent/merge-deploy", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify({ prNumber: 7, expectedHeadRef: "content-agent/a" }),
      }),
    );
    expect(ok.status).toBe(200);
    await expect(ok.json()).resolves.toMatchObject({ mergedBy: "vsvshinde1994" });

    vi.spyOn(serverLib, "mergePullRequestAndDeploy").mockRejectedValueOnce(
      new serverLib.MergeDeployError(409, "conflict"),
    );
    expect(
      (
        await mergeDeployPost(
          new Request("http://localhost:3000/api/content-agent/merge-deploy", {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ prNumber: 7 }),
          }),
        )
      ).status,
    ).toBe(409);

    vi.spyOn(serverLib, "mergePullRequestAndDeploy").mockRejectedValueOnce(new Error("boom"));
    expect(
      (
        await mergeDeployPost(
          new Request("http://localhost:3000/api/content-agent/merge-deploy", {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ prNumber: 7 }),
          }),
        )
      ).status,
    ).toBe(500);

    vi.spyOn(serverLib, "mergePullRequestAndDeploy").mockRejectedValueOnce("raw");
    expect(
      await (
        await mergeDeployPost(
          new Request("http://localhost:3000/api/content-agent/merge-deploy", {
            method: "POST",
            headers: { "Content-Type": "application/json", cookie },
            body: JSON.stringify({ prNumber: 7 }),
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to merge PR and deploy." });
  });

  it("covers all branches of GET /api/content-agent/pr-preview", async () => {
    process.env.AGENT_PASSPHRASE = "pw";

    expect(
      (
        await prPreviewGet(
          new Request("http://localhost:3000/api/content-agent/pr-preview?prNumber=1"),
        )
      ).status,
    ).toBe(401);

    expect(
      (
        await prPreviewGet(
          new Request("http://localhost:3000/api/content-agent/pr-preview", {
            headers: { "x-agent-passphrase": "pw" },
          }),
        )
      ).status,
    ).toBe(400);

    vi.spyOn(serverLib, "getPullRequestPreviewStatus").mockResolvedValueOnce({
      prNumber: 3,
      state: "ready",
      previewUrl: "https://x.vercel.app",
      inspectorUrl: null,
      description: null,
    });
    const ok = await prPreviewGet(
      new Request("http://localhost:3000/api/content-agent/pr-preview?prNumber=3", {
        headers: { "x-agent-passphrase": "pw", origin: "http://localhost:3000" },
      }),
    );
    expect(ok.status).toBe(200);

    vi.spyOn(serverLib, "getPullRequestPreviewStatus").mockRejectedValueOnce(
      new serverLib.MergeDeployError(404, "not found"),
    );
    expect(
      (
        await prPreviewGet(
          new Request("http://localhost:3000/api/content-agent/pr-preview?prNumber=3", {
            headers: { "x-agent-passphrase": "pw" },
          }),
        )
      ).status,
    ).toBe(404);

    vi.spyOn(serverLib, "getPullRequestPreviewStatus").mockRejectedValueOnce(new Error("boom"));
    expect(
      (
        await prPreviewGet(
          new Request("http://localhost:3000/api/content-agent/pr-preview?prNumber=3", {
            headers: { "x-agent-passphrase": "pw" },
          }),
        )
      ).status,
    ).toBe(500);

    vi.spyOn(serverLib, "getPullRequestPreviewStatus").mockRejectedValueOnce("raw");
    expect(
      await (
        await prPreviewGet(
          new Request("http://localhost:3000/api/content-agent/pr-preview?prNumber=3", {
            headers: { "x-agent-passphrase": "pw" },
          }),
        )
      ).json(),
    ).toEqual({ error: "Failed to fetch PR preview status." });
  });

  it("covers all auth route branches (/api/auth/me, logout, github, callback)", async () => {
    // Unauthenticated /me
    await expect(
      (await meGet(new Request("http://localhost:3000/api/auth/me"))).json(),
    ).resolves.toEqual({ authenticated: false, login: null, oauthConfigured: false });

    // Unconfigured /github and /callback
    expect((await githubAuthGet(new Request("http://localhost:3000/api/auth/github"))).status).toBe(503);
    expect((await callbackGet(new Request("http://localhost:3000/api/auth/callback"))).headers.get("Location")).toContain("auth=unconfigured");

    process.env.GITHUB_CLIENT_ID = "cid";
    process.env.GITHUB_CLIENT_SECRET = "csecret";
    process.env.SESSION_SECRET = "ssecret";
    process.env.ALLOWED_GITHUB_LOGIN = "vsvshinde1994";

    const authLib = await import("@/lib/contentAgentAuth");
    vi.spyOn(authLib, "createOAuthState").mockReturnValueOnce(null);
    expect((await githubAuthGet(new Request("http://localhost:3000/api/auth/github"))).status).toBe(503);

    const authRes = await githubAuthGet(
      new Request("https://portfolio.example.com/api/auth/github"),
    );
    expect(authRes.status).toBe(302);
    expect(authRes.headers.get("Set-Cookie")).toContain(OAUTH_STATE_COOKIE_NAME);

    // Invalid CSRF state
    expect(
      (await callbackGet(new Request("http://localhost:3000/api/auth/callback?code=1&state=bad"))).headers.get("Location"),
    ).toContain("auth=invalid_state");

    const makeCbReq = () => {
      const bundle = createOAuthState()!;
      return new Request(
        `http://localhost:3000/api/auth/callback?code=123&state=${encodeURIComponent(bundle.state)}`,
        {
          headers: {
            cookie: `${OAUTH_STATE_COOKIE_NAME}=${encodeURIComponent(bundle.cookieValue)}`,
          },
        },
      );
    };

    // token_failed
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("err", { status: 500 })));
    expect((await callbackGet(makeCbReq())).headers.get("Location")).toContain("auth=token_failed");

    // token_missing
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({})));
    expect((await callbackGet(makeCbReq())).headers.get("Location")).toContain("auth=token_missing");

    // user_failed
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "tok" }))
        .mockResolvedValueOnce(new Response("err", { status: 500 })),
    );
    expect((await callbackGet(makeCbReq())).headers.get("Location")).toContain("auth=user_failed");

    // forbidden
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "tok" }))
        .mockResolvedValueOnce(Response.json({ login: "other" })),
    );
    expect((await callbackGet(makeCbReq())).headers.get("Location")).toContain("auth=forbidden");

    // session_error
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "tok" }))
        .mockResolvedValueOnce(Response.json({ login: "vsvshinde1994" })),
    );
    vi.spyOn(authLib, "createSignedSession").mockReturnValueOnce(null);
    expect((await callbackGet(makeCbReq())).headers.get("Location")).toContain("auth=session_error");

    // success
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({ access_token: "tok" }))
        .mockResolvedValueOnce(Response.json({ login: "vsvshinde1994" })),
    );
    const success = await callbackGet(makeCbReq());
    expect(success.headers.get("Location")).toBe("http://localhost:3000/agent/");
    expect(success.headers.get("Set-Cookie")).toContain(SESSION_COOKIE_NAME);

    // /me authenticated & /logout
    const token = createSignedSession("vsvshinde1994")!;
    await expect(
      (
        await meGet(
          new Request("http://localhost:3000/api/auth/me", {
            headers: { cookie: `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}` },
          }),
        )
      ).json(),
    ).resolves.toEqual({ authenticated: true, login: "vsvshinde1994", oauthConfigured: true });

    const logout = await logoutPost(
      new Request("http://localhost:3000/api/auth/logout", { method: "POST" }),
    );
    expect(logout.headers.get("Set-Cookie")).toContain("Max-Age=0");
  });
});
