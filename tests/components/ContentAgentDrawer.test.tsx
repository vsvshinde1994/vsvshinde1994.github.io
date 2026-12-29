import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ContentAgentDrawer,
  ContentAgentPanel,
} from "@/components/ContentAgentDrawer";
import { PortfolioPreviewProvider } from "@/components/PortfolioPreviewProvider";
import { portfolio as basePortfolio } from "@/data/portfolio";

const PASSPHRASE_KEY = "portfolio-agent-passphrase-session";

interface MockRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: unknown) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
}

function renderPanel(opts: { embedded?: boolean; onClose?: () => void } = {}) {
  return render(
    <PortfolioPreviewProvider>
      {opts.onClose ? (
        <ContentAgentDrawer onClose={opts.onClose} />
      ) : (
        <ContentAgentPanel embedded={opts.embedded} />
      )}
    </PortfolioPreviewProvider>,
  );
}

describe("ContentAgentPanel & ContentAgentDrawer full coverage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    Reflect.deleteProperty(window, "SpeechRecognition");
    Reflect.deleteProperty(window, "webkitSpeechRecognition");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("handles status/auth fetch failures, empty instruction, missing auth, and passphrase clear/storage errors", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
      throw new Error("read blocked");
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const user = userEvent.setup();
    renderPanel({ onClose: vi.fn() });

    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));

    // Empty instruction error
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/enter a plain-english/i);

    // Click example prompt chip (also covers long & short prompt labels)
    await user.click(
      screen.getByRole("button", { name: /update my zscaler role/i }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/owner passphrase/i);

    // Type passphrase, clear it, and verify storage errors are ignored
    const pw = screen.getByLabelText(/owner passphrase/i);
    await user.type(pw, "secret");
    expect(window.sessionStorage.getItem(PASSPHRASE_KEY)).toBe("secret");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(window.sessionStorage.getItem(PASSPHRASE_KEY)).toBeNull();

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await user.type(pw, "a");
  });

  it("supports Voice Input unsupported fallback and SpeechRecognition lifecycle", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) =>
        Promise.resolve(
          String(url).includes("/api/auth/me")
            ? Response.json({ authenticated: false, login: null, oauthConfigured: true })
            : new Response("err", { status: 500 }),
        ),
      ),
    );
    const user = userEvent.setup();
    renderPanel();

    // Unsupported browser error
    await user.click(screen.getByRole("button", { name: /voice input/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/not supported/i);

    // Install mock SpeechRecognition
    const instances: MockRecognition[] = [];
    const getLatest = () => instances[instances.length - 1];
    class FakeSpeech {
      continuous = false;
      interimResults = false;
      lang = "";
      onresult = null;
      onerror = null;
      onend = null;
      start = vi.fn();
      stop = vi.fn();
      constructor() {
        instances.push(this);
      }
    }
    Object.defineProperty(window, "webkitSpeechRecognition", {
      value: FakeSpeech,
      configurable: true,
    });

    await user.click(screen.getByRole("button", { name: /voice input/i }));
    expect(screen.getByRole("button", { name: /stop listening/i })).toBeInTheDocument();

    // Emit final + interim + empty transcript results
    act(() => {
      getLatest().onresult?.({
        resultIndex: 0,
        results: [
          { isFinal: true, 0: { transcript: "Update headline" } },
          { isFinal: false, 0: { transcript: "to staff" } },
          { isFinal: false, 0: {} },
        ],
      });
    });
    expect(screen.getByLabelText(/describe content or ui/i)).toHaveValue(
      "Update headline to staff",
    );

    // Toggle stop listening
    await user.click(screen.getByRole("button", { name: /stop listening/i }));
    expect(getLatest().stop).toHaveBeenCalled();

    // Restart, emit error and end
    await user.click(screen.getByRole("button", { name: /voice input/i }));
    act(() => {
      getLatest().onerror?.({ error: "no-speech" });
      getLatest().onend?.();
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/no-speech/i);
  });

  it("handles GitHub OAuth sign-in, sign-out (success & network error), and unauthenticated prompt errors", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/api/auth/me")) {
        return Promise.resolve(
          Response.json({
            authenticated: true,
            login: "vsvshinde1994",
            oauthConfigured: true,
          }),
        );
      }
      if (String(url).includes("/api/auth/logout")) {
        return Promise.resolve(Response.json({ ok: true }));
      }
      return Promise.resolve(
        Response.json({
          configured: true,
          llmProvider: "gemini",
          githubReady: true,
          deployHookReady: true,
          repo: "owner/repo",
        }),
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const user = userEvent.setup();
    renderPanel({ embedded: true });

    expect(await screen.findByText(/signed in via github as @vsvshinde1994/i)).toBeInTheDocument();
    expect(screen.getByText(/llm: gemini api/i)).toBeInTheDocument();
    expect(screen.getByText(/github pr: connected/i)).toBeInTheDocument();
    expect(screen.getByText(/deploy hook: ready/i)).toBeInTheDocument();

    // Sign out succeeds
    await user.click(screen.getByRole("button", { name: /sign out/i }));
    expect(await screen.findByRole("link", { name: /sign in with github/i })).toBeInTheDocument();

    // Missing auth message now asks for GitHub sign-in
    await user.type(screen.getByLabelText(/describe content or ui/i), "Update headline");
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/sign in with github/i);
  });

  it("handles full content propose -> live preview -> reset -> PR -> preview polling -> merge & deploy flow", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

    let previewCalls = 0;
    const updatedPortfolio = structuredClone(basePortfolio);
    updatedPortfolio.profile.headline = "Principal UI Engineer";
    // Remove placeholder URL so errorCount = 0 and issues = []
    updatedPortfolio.projects[0].githubUrl = "https://github.com/vsvshinde1994/gemini-rag-eval";

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const s = String(url);
      if (s.includes("/api/auth/me")) {
        return Promise.resolve(
          Response.json({
            authenticated: true,
            login: "vsvshinde1994",
            oauthConfigured: true,
          }),
        );
      }
      if (s.includes("/api/content-agent/status")) {
        return Promise.resolve(
          Response.json({
            configured: true,
            llmProvider: "gemini",
            githubReady: true,
            deployHookReady: true,
            repo: "owner/repo",
          }),
        );
      }
      if (s.includes("/api/content-agent/propose")) {
        return Promise.resolve(
          Response.json({
            patch: {
              summary: "Update headline",
              operations: [
                { type: "update_profile", fields: { headline: "Principal UI Engineer" } },
              ],
            },
            updatedPortfolio,
            issues: [],
            engine: "gemini",
            model: "gemini-3.5-flash-lite",
          }),
        );
      }
      if (s.includes("/api/content-agent/apply")) {
        return Promise.resolve(
          Response.json({
            prUrl: "https://github.com/owner/repo/pull/42",
            prNumber: 42,
            branch: "content-agent/42",
          }),
        );
      }
      if (s.includes("/api/content-agent/pr-preview")) {
        previewCalls += 1;
        if (previewCalls === 1) {
          return Promise.resolve(
            Response.json({
              prNumber: 42,
              state: "missing",
              previewUrl: null,
              inspectorUrl: "https://vercel.com/t/p/1",
              description: null,
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            prNumber: 42,
            state: "ready",
            previewUrl: "https://pr-42.vercel.app",
            inspectorUrl: "https://vercel.com/t/p/1",
            description: "Ready",
          }),
        );
      }
      if (s.includes("/api/content-agent/merge-deploy")) {
        return Promise.resolve(
          Response.json({
            merged: true,
            alreadyMerged: false,
            prNumber: 42,
            prUrl: "https://github.com/owner/repo/pull/42",
            mergeCommitSha: "abcdef123456",
            deployTriggered: true,
            deployJobId: "job-99",
            deployState: "PENDING",
            mergedBy: "vsvshinde1994",
          }),
        );
      }
      return Promise.resolve(Response.json({}));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPanel();
    expect(await screen.findByText(/signed in via github/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/describe content or ui/i), {
      target: { value: "Update my headline to Principal UI Engineer" },
    });
    await user.click(screen.getByRole("button", { name: /propose update/i }));

    expect(await screen.findByText(/review proposed patch/i)).toBeInTheDocument();
    expect(screen.getByText(/no duplicate entries/i)).toBeInTheDocument();

    // Live preview + Reset draft
    await user.click(screen.getByRole("button", { name: /apply live preview/i }));
    expect(screen.getByRole("button", { name: /live preview updated/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset" }));

    // Open PR
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByText(/pull request #42 opened/i)).toBeInTheDocument();

    // Polling moves from missing -> ready
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    expect(screen.getByText(/waiting for vercel preview deployment/i)).toBeInTheDocument();

    // Manual Refresh moves to ready with Build details
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    expect(
      await screen.findByRole("link", { name: /preview applied changes/i }),
    ).toHaveAttribute("href", "https://pr-42.vercel.app");

    // Merge & Deploy confirm / cancel / confirm
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #42 & deploy/i }));

    expect(await screen.findByText(/pr #42 merged by @vsvshinde1994/i)).toBeInTheDocument();
    expect(screen.getByText(/vercel deploy triggered/i)).toBeInTheDocument();
  });

  it("handles Code / UI Agent auto-routing, CodeFilePreview modes, PR preview error, and alreadyMerged note", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    window.sessionStorage.setItem(PASSPHRASE_KEY, "secret-pw");

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const s = String(url);
      if (s.includes("/api/auth/me")) {
        return Promise.resolve(
          Response.json({
            authenticated: false,
            login: null,
            oauthConfigured: false,
          }),
        );
      }
      if (s.includes("/api/content-agent/status")) {
        return Promise.resolve(
          Response.json({
            configured: true,
            llmProvider: "fallback",
            githubReady: true,
            deployHookReady: false,
            repo: "owner/repo",
          }),
        );
      }
      if (s.includes("/api/content-agent/propose")) {
        return Promise.resolve(
          Response.json(
            { error: "Out of content scope", code: "OUT_OF_CONTENT_SCOPE" },
            { status: 422 },
          ),
        );
      }
      if (s.includes("/api/content-agent/code-propose")) {
        return Promise.resolve(
          Response.json({
            summary: "Add glow to Hero",
            explanation: "Updated Tailwind classes",
            model: "gemini-3.5-flash-lite",
            files: [
              {
                path: "src/components/Hero.tsx",
                originalContent: "line1\nline2\nline3\nline4\nline5\nline6\nline7\nline8\nline9\nline10",
                updatedContent: "line1\nlineTWO\nline3\nline4\nline5\nline6\nline7\nline8\nlineNINE\nline10",
                exists: true,
              },
              {
                path: "src/components/Same.tsx",
                originalContent: "same",
                updatedContent: "same",
                exists: true,
              },
              {
                path: "src/components/NewPill.tsx",
                originalContent: "",
                updatedContent: "export const NewPill = () => null;",
                exists: false,
              },
              {
                path: "src/components/Huge.tsx",
                originalContent: Array.from({ length: 410 }, (_, i) => `a${i}`).join("\n"),
                updatedContent: Array.from({ length: 410 }, (_, i) => `b${i}`).join("\n"),
                exists: true,
              },
            ],
          }),
        );
      }
      if (s.includes("/api/content-agent/code-apply")) {
        return Promise.resolve(
          Response.json({
            prUrl: "https://github.com/owner/repo/pull/55",
            prNumber: 55,
            branch: "code-agent/55",
            filesChanged: ["src/components/Hero.tsx"],
          }),
        );
      }
      if (s.includes("/api/content-agent/pr-preview")) {
        return Promise.resolve(
          Response.json({
            prNumber: 55,
            state: "error",
            previewUrl: null,
            inspectorUrl: "https://vercel.com/t/p/err",
            description: "Build failed",
          }),
        );
      }
      return Promise.resolve(Response.json({}));
    });
    vi.stubGlobal("fetch", fetchMock);

    renderPanel();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), {
      target: { value: "Add glow to Hero" },
    });
    await user.click(screen.getByRole("button", { name: /propose update/i }));

    expect(await screen.findByText(/review proposed code changes/i)).toBeInTheDocument();
    expect(screen.getByText(/no line changes detected/i)).toBeInTheDocument();
    expect(screen.getByText(/large diff truncated/i)).toBeInTheDocument();

    // Toggle Diff <-> Full file on first file preview
    const fullButtons = screen.getAllByRole("button", { name: "Full file" });
    await user.click(fullButtons[0]);
    const diffButtons = screen.getAllByRole("button", { name: "Diff" });
    await user.click(diffButtons[0]);

    // Open Code PR and check preview error state + unauthenticated disabled Merge button
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(await screen.findByText(/pull request #55 opened/i)).toBeInTheDocument();
    expect(screen.getByText(/files: src\/components\/hero\.tsx/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /merge pr & deploy/i })).toBeDisabled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    expect(screen.getByText(/vercel preview build failed/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view logs/i })).toHaveAttribute(
      "href",
      "https://vercel.com/t/p/err",
    );
  });

  it("handles error branches across propose, code-propose, apply, code-apply, merge-deploy, and validation errors", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(PASSPHRASE_KEY, "secret-pw");

    const errorPortfolio = structuredClone(basePortfolio);
    const errorIssue = [
      {
        severity: "error" as const,
        code: "INVERTED_DATE_RANGE",
        message: "Dates inverted",
        field: "experience[0].period",
      },
    ];

    // 1. Content propose HTTP error
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(
            Response.json({ authenticated: true, login: "v", oauthConfigured: true }),
          );
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "gemini", githubReady: false, deployHookReady: false, repo: "o/r" }));
        }
        if (s.includes("/api/content-agent/propose")) {
          return Promise.resolve(Response.json({}, { status: 500 }));
        }
        return Promise.reject(new Error("boom"));
      }),
    );
    const { unmount } = renderPanel();
    expect(await screen.findByText(/signed in via github/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "x" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/backend propose failed/i);

    // 2. Network throw on propose
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("raw-err"));
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/could not reach/i);

    // 3. Code propose failure
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/propose") && !String(url).includes("code-")) {
          return Promise.resolve(Response.json({ code: "OUT_OF_CONTENT_SCOPE" }, { status: 422 }));
        }
        return Promise.resolve(Response.json({}, { status: 500 }));
      }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/code propose failed/i);

    // 4. Successful propose with validation error disables Open PR + sign out error ignored
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/logout")) return Promise.reject(new Error("net"));
        return Promise.resolve(
          Response.json({
            patch: { summary: "Bad", operations: [] },
            updatedPortfolio: errorPortfolio,
            issues: errorIssue,
            engine: "local-parser",
          }),
        );
      }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(screen.getByText(/\[error\]/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /approve & open pr/i })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: /sign out/i }));

    unmount();

    // 5. code-apply HTTP failure + network error + merge-deploy alreadyMerged note + merge failure
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(
            Response.json({ authenticated: true, login: "v", oauthConfigured: true }),
          );
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "fallback", githubReady: true, deployHookReady: false, repo: "o/r" }));
        }
        if (s.includes("/api/content-agent/propose")) {
          return Promise.resolve(Response.json({ code: "OUT_OF_CONTENT_SCOPE" }, { status: 422 }));
        }
        if (s.includes("/api/content-agent/code-propose")) {
          return Promise.resolve(
            Response.json({
              summary: "S",
              explanation: "",
              files: [{ path: "src/components/Hero.tsx", originalContent: "a", updatedContent: "b", exists: true }],
            }),
          );
        }
        if (s.includes("/api/content-agent/code-apply")) {
          return Promise.resolve(Response.json({}, { status: 500 }));
        }
        return Promise.resolve(Response.json({}));
      }),
    );
    renderPanel();
    expect(await screen.findByText(/signed in via github/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "y" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    await user.click(await screen.findByRole("button", { name: /approve & open code pr/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/code pr creation failed/i);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("raw-code-apply"));
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/could not reach \/api\/content-agent\/code-apply/i);

    // Succeed opening code PR, then test merge error, network throw, and alreadyMerged note
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          prUrl: "https://github.com/o/r/pull/7",
          prNumber: 7,
          branch: "code-agent/7",
        }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(await screen.findByText(/pull request #7 opened/i)).toBeInTheDocument();

    // Merge HTTP error
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({}, { status: 409 })));
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #7 & deploy/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/merge & deploy failed/i);

    // Merge network throw
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce("raw-merge"));
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #7 & deploy/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach \/api\/content-agent\/merge-deploy/i);

    // Already merged without deploy hook triggered
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({
          merged: true,
          alreadyMerged: true,
          deployTriggered: false,
          deployNote: "Set VERCEL_DEPLOY_HOOK_URL",
        }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #7 & deploy/i }));
    expect(await screen.findByText(/was already merged/i)).toBeInTheDocument();
    expect(screen.getByText("Set VERCEL_DEPLOY_HOOK_URL")).toBeInTheDocument();
    // Retry Deploy Hook -> Confirm Deploy Hook -> pending deploy -> deployTriggered with null jobId/state
    await user.click(screen.getByRole("button", { name: /retry deploy hook/i }));
    expect(screen.getByRole("button", { name: /confirm deploy hook/i })).toBeInTheDocument();

    let resolveMerge!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(
        () =>
          new Promise<Response>((resolve) => {
            resolveMerge = resolve;
          }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /confirm deploy hook/i }));
    expect(screen.getByRole("button", { name: /merging & deploying/i })).toBeDisabled();
    resolveMerge(
      Response.json({
        merged: true,
        alreadyMerged: true,
        deployTriggered: true,
        deployJobId: null,
        deployState: null,
      }),
    );
    expect(await screen.findByText(/vercel deploy triggered/i)).toBeInTheDocument();
  });

  it("covers unmount cancellation for initial status/auth fetches and Sign in link on PR card", async () => {
    let rejectStatus!: (e: unknown) => void;
    let resolveMe!: (r: Response) => void;
    let rejectMe!: (e: unknown) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/status")) {
          return new Promise<Response>((_, reject) => {
            rejectStatus = reject;
          });
        }
        return new Promise<Response>((resolve, reject) => {
          resolveMe = resolve;
          rejectMe = reject;
        });
      }),
    );
    const { unmount: u1 } = renderPanel();
    u1();
    rejectStatus(new Error("aborted"));
    resolveMe(Response.json({ authenticated: false, login: null, oauthConfigured: true }));

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "gemini", githubReady: true, repo: "o/r" }));
        }
        return new Promise<Response>((_, reject) => {
          rejectMe = reject;
        });
      }),
    );
    const { unmount: u2 } = renderPanel();
    u2();
    rejectMe(new Error("aborted"));

    // Sign in link visible on PR card when unauthenticated + oauthConfigured
    window.sessionStorage.setItem(PASSPHRASE_KEY, "pw");
    const cleanPortfolio = structuredClone(basePortfolio);
    cleanPortfolio.projects[0].githubUrl = "https://github.com/vsvshinde1994/gemini-rag-eval";
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(Response.json({ authenticated: false, login: null, oauthConfigured: true }));
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "gemini", githubReady: true, repo: "o/r" }));
        }
        if (s.includes("/api/content-agent/propose")) {
          return Promise.resolve(
            Response.json({ patch: { summary: "S", operations: [] }, updatedPortfolio: cleanPortfolio, issues: [], engine: "gemini" }),
          );
        }
        if (s.includes("/api/content-agent/apply")) {
          return Promise.resolve(Response.json({ prUrl: "https://github.com/o/r/pull/400", prNumber: 400, branch: "b" }));
        }
        return Promise.resolve(new Response("", { status: 500 }));
      }),
    );
    const user = userEvent.setup();
    renderPanel();
    expect(await screen.findByRole("link", { name: /sign in with github/i })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "x" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    await user.click(await screen.findByRole("button", { name: /approve & open pr/i }));
    await screen.findByText(/pull request #400 opened/i);
    expect(screen.getAllByRole("link", { name: /sign in with github/i }).length).toBeGreaterThanOrEqual(2);

    // Sign in -> propose -> sign out -> click Approve & Open PR to hit OAuth missing-auth error
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(Response.json({ authenticated: true, login: "v", oauthConfigured: true }));
        }
        if (s.includes("/api/auth/logout")) return Promise.resolve(Response.json({ ok: true }));
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "gemini", githubReady: true, repo: "o/r" }));
        }
        if (s.includes("/propose") && !s.includes("code-")) {
          return Promise.resolve(
            Response.json({ patch: { summary: "S", operations: [] }, updatedPortfolio: cleanPortfolio, issues: [], engine: "gemini" }),
          );
        }
        return Promise.resolve(Response.json({}));
      }),
    );
    window.sessionStorage.clear();
    renderPanel();
    expect(await screen.findByText(/signed in via github/i)).toBeInTheDocument();
    const inputs = screen.getAllByLabelText(/describe content or ui/i);
    fireEvent.change(inputs[inputs.length - 1], { target: { value: "z" } });
    const proposeBtns = screen.getAllByRole("button", { name: /propose update/i });
    await user.click(proposeBtns[proposeBtns.length - 1]);
    await screen.findAllByRole("button", { name: /approve & open pr/i });
    await user.click(screen.getByRole("button", { name: /sign out/i }));
    await screen.findAllByRole("link", { name: /sign in with github/i });
    const openPrBtns = screen.getAllByRole("button", { name: /approve & open pr/i });
    await user.click(openPrBtns[openPrBtns.length - 1]);
    expect(screen.getAllByRole("alert").some((el) => /sign in with github/i.test(el.textContent ?? ""))).toBe(true);
  });

  it("covers content PR error/network branches, preview poll catch/null, and missing model/issues/filesChanged fallbacks", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    window.sessionStorage.setItem(PASSPHRASE_KEY, "pw");

    let pollCount = 0;
    const cleanPortfolio = structuredClone(basePortfolio);
    cleanPortfolio.projects[0].githubUrl = "https://github.com/vsvshinde1994/gemini-rag-eval";

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(
            Response.json({ authenticated: false, login: null, oauthConfigured: false }),
          );
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(
            Response.json({ configured: true, llmProvider: "fallback", githubReady: true, deployHookReady: false, repo: "o/r" }),
          );
        }
        if (s.includes("/api/content-agent/propose")) {
          return Promise.resolve(
            Response.json({
              patch: { summary: "S", operations: [] },
              updatedPortfolio: cleanPortfolio,
            }),
          );
        }
        if (s.includes("/api/content-agent/apply")) {
          return Promise.resolve(Response.json({}, { status: 500 }));
        }
        if (s.includes("/api/content-agent/pr-preview")) {
          pollCount += 1;
          if (pollCount === 1) return Promise.reject(new Error("transient"));
          return Promise.resolve(new Response("err", { status: 500 }));
        }
        return Promise.resolve(Response.json({}));
      }),
    );

    renderPanel();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "x" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(await screen.findByText(/review proposed patch/i)).toBeInTheDocument();

    // apply HTTP failure
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/pr creation failed/i);

    // apply network throw
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce("raw-apply"));
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not reach \/api\/content-agent\/apply/i);

    // apply missing auth
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/owner passphrase/i);

    // Restore passphrase & succeed opening PR, triggering preview poll transient error + !res.ok
    await user.type(screen.getByLabelText(/owner passphrase/i), "pw");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/apply")) {
          return Promise.resolve(
            Response.json({
              prUrl: "https://github.com/o/r/pull/101",
              prNumber: 101,
              branch: "content-agent/101",
            }),
          );
        }
        pollCount += 1;
        if (pollCount === 1) return Promise.reject(new Error("transient"));
        return Promise.resolve(new Response("", { status: 500 }));
      }),
    );
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByText(/pull request #101 opened/i)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100);
    });
    await user.click(screen.getByRole("button", { name: /refresh/i }));
  });

  it("covers non-JSON responses, ready polling exit, and code-apply missing auth", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    window.sessionStorage.setItem(PASSPHRASE_KEY, "pw");

    // 1. Propose returns invalid JSON (hits res.json().catch(() => null))
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("read blocked");
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(new Response("", { status: 500 }));
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(
            Response.json({ configured: true, llmProvider: "gemini", githubReady: true, deployHookReady: false, repo: "o/r" }),
          );
        }
        return Promise.resolve(new Response("not-json", { status: 200 }));
      }),
    );
    const { unmount } = renderPanel();
    vi.restoreAllMocks();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "x" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/backend propose failed/i);

    // 2. code-propose invalid JSON
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/propose") && !String(url).includes("code-")) {
          return Promise.resolve(Response.json({ code: "OUT_OF_CONTENT_SCOPE" }, { status: 422 }));
        }
        return Promise.resolve(new Response("not-json", { status: 200 }));
      }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/code propose failed/i);

    // 3. code-propose succeeds -> clear auth -> hit missing auth error -> restore -> code-apply invalid JSON -> code-apply OK -> polling ready exit
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/propose") && !String(url).includes("code-")) {
          return Promise.resolve(Response.json({ code: "OUT_OF_CONTENT_SCOPE" }, { status: 422 }));
        }
        return Promise.resolve(
          Response.json({
            summary: "S",
            explanation: "",
            files: [{ path: "src/components/Hero.tsx", originalContent: "a", updatedContent: "b", exists: true }],
          }),
        );
      }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    await screen.findByRole("button", { name: /approve & open code pr/i });

    await user.click(screen.getByRole("button", { name: "Clear" }));
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/owner passphrase/i);

    await user.type(screen.getByLabelText(/owner passphrase/i), "pw");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("bad", { status: 200 })));
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/code pr creation failed/i);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/code-apply")) {
          return Promise.resolve(
            Response.json({ prUrl: "https://github.com/o/r/pull/200", prNumber: 200, branch: "code-agent/200" }),
          );
        }
        if (String(url).includes("/pr-preview")) {
          return Promise.resolve(
            Response.json({
              prNumber: 200,
              state: "ready",
              previewUrl: "https://pr-200.vercel.app",
              inspectorUrl: null,
              description: null,
            }),
          );
        }
        return Promise.resolve(Response.json({}));
      }),
    );
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    await screen.findByText(/pull request #200 opened/i);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    expect(screen.getByRole("link", { name: /preview applied changes/i })).toBeInTheDocument();

    // Error instance rejections across propose & code-apply + drafting stage
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("propose-net")));
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("propose-net");

    let resolveCode!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/propose") && !s.includes("code-")) {
          return Promise.resolve(Response.json({ code: "OUT_OF_CONTENT_SCOPE" }, { status: 422 }));
        }
        return new Promise<Response>((r) => {
          resolveCode = r;
        });
      }),
    );
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    expect(await screen.findByRole("button", { name: /drafting code \/ ui pr/i })).toBeDisabled();
    resolveCode(
      Response.json({
        summary: "S",
        explanation: "",
        files: [{ path: "src/components/Hero.tsx", originalContent: "a", updatedContent: "b", exists: true }],
      }),
    );
    await screen.findByRole("button", { name: /approve & open code pr/i });

    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("code-apply-net")));
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("code-apply-net");

    // Re-open PR #200 so Refresh button is present for non-JSON test
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        Response.json({ prUrl: "https://github.com/o/r/pull/200", prNumber: 200, branch: "code-agent/200" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    await screen.findByText(/pull request #200 opened/i);

    // Test fetchPrPreview non-JSON response + unmount cancellation during pending poll
    let resolvePendingPreview!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/pr-preview")) {
          return new Promise<Response>((resolve) => {
            resolvePendingPreview = resolve;
          });
        }
        return Promise.resolve(new Response("not-json", { status: 200 }));
      }),
    );
    // Click Refresh once for non-JSON branch
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("not-json", { status: 200 })));
    await user.click(screen.getByRole("button", { name: /refresh/i }));

    // Trigger another poll and unmount before promise settles
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/pr-preview")) {
          return new Promise<Response>((resolve) => {
            resolvePendingPreview = resolve;
          });
        }
        return Promise.resolve(
          Response.json({ prUrl: "https://github.com/o/r/pull/201", prNumber: 201, branch: "code-agent/201" }),
        );
      }),
    );
    await user.click(screen.getByRole("button", { name: /approve & open code pr/i }));
    await screen.findByText(/pull request #201 opened/i);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2600);
    });
    unmount();
    resolvePendingPreview?.(
      Response.json({ prNumber: 201, state: "ready", previewUrl: "https://x.vercel.app", inspectorUrl: null, description: null }),
    );
  });

  it("covers apply/merge-deploy non-JSON responses", async () => {
    const user = userEvent.setup();
    window.sessionStorage.setItem(PASSPHRASE_KEY, "pw");
    const cleanPortfolio = structuredClone(basePortfolio);
    cleanPortfolio.projects[0].githubUrl = "https://github.com/vsvshinde1994/gemini-rag-eval";

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        const s = String(url);
        if (s.includes("/api/auth/me")) {
          return Promise.resolve(Response.json({ authenticated: true, login: "v", oauthConfigured: true }));
        }
        if (s.includes("/api/content-agent/status")) {
          return Promise.resolve(Response.json({ configured: true, llmProvider: "gemini", githubReady: true, deployHookReady: true, repo: "o/r" }));
        }
        if (s.includes("/api/content-agent/propose")) {
          return Promise.resolve(
            Response.json({
              patch: { summary: "S", operations: [] },
              updatedPortfolio: cleanPortfolio,
              issues: [],
              engine: "gemini",
            }),
          );
        }
        return Promise.resolve(new Response("not-json", { status: 200 }));
      }),
    );

    renderPanel();
    expect(await screen.findByText(/signed in via github/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/describe content or ui/i), { target: { value: "x" } });
    await user.click(screen.getByRole("button", { name: /propose update/i }));
    await user.click(await screen.findByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/pr creation failed/i);

    // Error instance on apply & merge-deploy
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("apply-net")));
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("apply-net");

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/apply")) {
          return Promise.resolve(
            Response.json({ prUrl: "https://github.com/o/r/pull/300", prNumber: 300, branch: "content-agent/300" }),
          );
        }
        return Promise.resolve(new Response("not-json", { status: 200 }));
      }),
    );
    await user.click(screen.getByRole("button", { name: /approve & open pr/i }));
    await screen.findByText(/pull request #300 opened/i);
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #300 & deploy/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/merge & deploy failed/i);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("merge-net")));
    await user.click(screen.getByRole("button", { name: /merge pr & deploy/i }));
    await user.click(screen.getByRole("button", { name: /confirm merge #300 & deploy/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("merge-net");
  });
});
