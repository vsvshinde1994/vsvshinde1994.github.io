"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { PortfolioData } from "@/data/portfolio";
import {
  computeCompactLineDiff,
  getAgentApiBaseUrl,
  validatePortfolio,
  type PortfolioPatch,
  type ValidationIssue,
} from "@/lib/contentAgent";
import { usePortfolio } from "@/components/PortfolioPreviewProvider";

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: {
    resultIndex: number;
    results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  /* v8 ignore next -- only invoked from client click handler */
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface CodeFileEdit {
  path: string;
  originalContent: string;
  updatedContent: string;
  exists: boolean;
}

interface CodeProposal {
  summary: string;
  explanation: string;
  files: CodeFileEdit[];
  model?: string;
}

interface AgentStatus {
  configured: boolean;
  llmProvider: "gemini" | "fallback";
  githubReady: boolean;
  codeAgentReady?: boolean;
  oauthReady?: boolean;
  deployHookReady?: boolean;
  repo: string;
}

interface MergeDeployState {
  merged: boolean;
  alreadyMerged: boolean;
  prNumber: number;
  prUrl: string;
  mergeCommitSha: string | null;
  deployTriggered: boolean;
  deployJobId: string | null;
  deployState: string | null;
  deployNote?: string;
  mergedBy?: string;
}

interface AuthSessionState {
  authenticated: boolean;
  login: string | null;
  oauthConfigured: boolean;
}

interface PrPreviewState {
  prNumber: number;
  state: "pending" | "ready" | "error" | "missing";
  previewUrl: string | null;
  inspectorUrl: string | null;
  description: string | null;
  checkStatus?: "pending" | "success" | "failure" | "error";
  checkTitle?: string;
}

function CodeFilePreview({ file }: { file: CodeFileEdit }) {
  const [viewMode, setViewMode] = useState<"diff" | "full">("diff");
  const diff = useMemo(
    () => computeCompactLineDiff(file.originalContent, file.updatedContent),
    [file.originalContent, file.updatedContent],
  );
  const origLines = file.originalContent
    ? file.originalContent.split("\n").length
    : 0;
  const nextLines = file.updatedContent.split("\n").length;

  return (
    <details
      open
      className="rounded-xl border border-[var(--border)] bg-[var(--code-bg)]"
    >
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 font-mono text-[11px] text-[var(--code-fg)]">
        <span className="truncate">{file.path}</span>
        <span className="flex shrink-0 items-center gap-2 text-[10px]">
          {file.exists ? (
            <>
              <span className="text-[var(--emerald)]">+{diff.added}</span>
              <span className="text-rose-400">-{diff.removed}</span>
            </>
          ) : (
            <span className="text-[var(--cyan)]">new ({nextLines} lines)</span>
          )}
        </span>
      </summary>
      <div className="flex items-center justify-between gap-2 border-t border-white/10 px-3 py-1.5 font-mono text-[10px] text-[var(--fg-subtle)]">
        <span>
          {file.exists ? `${origLines} → ${nextLines} lines` : `${nextLines} lines`}
          {viewMode === "diff" && diff.truncated ? " (large diff truncated)" : ""}
        </span>
        <div className="inline-flex rounded-md border border-white/10 p-0.5">
          <button
            type="button"
            onClick={() => setViewMode("diff")}
            className={`cursor-pointer rounded px-2 py-0.5 ${
              viewMode === "diff"
                ? "bg-white/15 text-[var(--code-fg)]"
                : "text-[var(--fg-subtle)] hover:text-[var(--code-fg)]"
            }`}
          >
            Diff
          </button>
          <button
            type="button"
            onClick={() => setViewMode("full")}
            className={`cursor-pointer rounded px-2 py-0.5 ${
              viewMode === "full"
                ? "bg-white/15 text-[var(--code-fg)]"
                : "text-[var(--fg-subtle)] hover:text-[var(--code-fg)]"
            }`}
          >
            Full file
          </button>
        </div>
      </div>
      {viewMode === "diff" ? (
        <pre className="max-h-64 overflow-auto border-t border-white/10 py-2 font-mono text-[10.5px] leading-relaxed">
          {diff.lines.length === 0 ? (
            <div className="px-3 text-[var(--fg-subtle)]">No line changes detected.</div>
          ) : (
            diff.lines.map((line, idx) => (
              <div
                key={`${line.kind}-${idx}`}
                className={`whitespace-pre px-3 ${
                  line.kind === "add"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : line.kind === "del"
                      ? "bg-rose-500/15 text-rose-300"
                      : line.kind === "gap"
                        ? "py-0.5 text-[var(--fg-subtle)]"
                        : "text-[var(--code-fg)]/80"
                }`}
              >
                {line.kind === "add"
                  ? `+ ${line.text}`
                  : line.kind === "del"
                    ? `- ${line.text}`
                    : line.kind === "gap"
                      ? line.text
                      : `  ${line.text}`}
              </div>
            ))
          )}
        </pre>
      ) : (
        <pre className="max-h-64 overflow-auto border-t border-white/10 p-3 font-mono text-[10.5px] text-[var(--code-fg)]">
          <code>{file.updatedContent}</code>
        </pre>
      )}
    </details>
  );
}

interface ContentAgentPanelProps {
  embedded?: boolean;
  onClose?: () => void;
}

const PASSPHRASE_SESSION_KEY = "portfolio-agent-passphrase-session";
const passphraseListeners = new Set<() => void>();

function readPassphraseSnapshot(): string {
  /* v8 ignore next -- client-only snapshot; SSR uses getServerSnapshot */
  if (typeof window === "undefined") return "";
  try {
    return window.sessionStorage.getItem(PASSPHRASE_SESSION_KEY) ?? "";
  } catch {
    return "";
  }
}

function writePassphraseSnapshot(next: string) {
  /* v8 ignore next -- client-only mutator */
  if (typeof window === "undefined") return;
  try {
    if (next) {
      window.sessionStorage.setItem(PASSPHRASE_SESSION_KEY, next);
    } else {
      window.sessionStorage.removeItem(PASSPHRASE_SESSION_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
  passphraseListeners.forEach((listener) => listener());
}

function subscribePassphrase(onStoreChange: () => void) {
  passphraseListeners.add(onStoreChange);
  return () => {
    passphraseListeners.delete(onStoreChange);
  };
}

export function ContentAgentPanel({
  embedded = false,
  onClose,
}: ContentAgentPanelProps) {
  const { portfolio, isDraftActive, applyDraft, discardDraft } = usePortfolio();

  const [instruction, setInstruction] = useState("");
  const passphrase = useSyncExternalStore(
    subscribePassphrase,
    readPassphraseSnapshot,
    () => "",
  );
  const [status, setStatus] = useState<AgentStatus | null>(null);
  const [authSession, setAuthSession] = useState<AuthSessionState | null>(null);
  const [proposeStage, setProposeStage] = useState<"idle" | "analyzing" | "code">("idle");
  const isProposing = proposeStage !== "idle";
  const [isApplyingPr, setIsApplyingPr] = useState(false);
  const [isMergingDeploy, setIsMergingDeploy] = useState(false);
  const [confirmMergePr, setConfirmMergePr] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const baseInstructionRef = useRef("");
  const [error, setError] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState<string | null>(null);

  const [proposedPatch, setProposedPatch] = useState<PortfolioPatch | null>(null);
  const [proposedData, setProposedData] = useState<PortfolioData | null>(null);
  const [codeProposal, setCodeProposal] = useState<CodeProposal | null>(null);
  const [issues, setIssues] = useState<ValidationIssue[]>(() =>
    validatePortfolio(portfolio),
  );
  const [previewApplied, setPreviewApplied] = useState(false);
  const [prResult, setPrResult] = useState<{
    prUrl: string;
    prNumber: number;
    branch: string;
    filesChanged?: string[];
  } | null>(null);
  const [prPreview, setPrPreview] = useState<PrPreviewState | null>(null);
  const [isCheckingPreview, setIsCheckingPreview] = useState(false);
  const [mergeResult, setMergeResult] = useState<MergeDeployState | null>(null);

  const apiBase = getAgentApiBaseUrl();

  function updatePassphrase(next: string) {
    writePassphraseSnapshot(next);
  }

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiBase}/api/content-agent/status`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AgentStatus | null) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    fetch(`${apiBase}/api/auth/me`, { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AuthSessionState | null) => {
        if (!cancelled && data) setAuthSession(data);
      })
      .catch(() => {
        if (!cancelled) setAuthSession(null);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase]);

  async function handleSignOut() {
    try {
      await fetch(`${apiBase}/api/auth/logout`, {
        method: "POST",
        credentials: "include",
      });
      setAuthSession((prev) =>
        /* v8 ignore next -- Sign Out button only renders while authSession is non-null */
        prev ? { ...prev, authenticated: false, login: null } : null,
      );
    } catch {
      // Ignore network errors on sign out
    }
  }

  const errorCount = issues.filter((i) => i.severity === "error").length;
  const warningCount = issues.filter((i) => i.severity === "warning").length;

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  function toggleVoiceMode() {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError(
        "Voice mode is not supported in this browser. Try Chrome or Edge.",
      );
      return;
    }

    setError(null);
    baseInstructionRef.current = instruction.trim();

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onresult = (event) => {
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0]?.transcript ?? "";
        if (event.results[i].isFinal) {
          finalChunk += `${transcript} `;
        } else {
          interimChunk += transcript;
        }
      }
      /* v8 ignore next -- only empty interim chunk emits no final chunk in tests */
      if (finalChunk.trim()) {
        baseInstructionRef.current = [
          baseInstructionRef.current,
          finalChunk.trim(),
        ]
          .filter(Boolean)
          .join(" ");
      }
      const combined = [baseInstructionRef.current, interimChunk.trim()]
        .filter(Boolean)
        .join(" ");
      setInstruction(combined);
    };

    recognition.onerror = (event) => {
      setError(`Voice input error: ${event.error}`);
      setIsListening(false);
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }

  const fetchPrPreview = useCallback(
    async (prNumber: number): Promise<PrPreviewState | null> => {
      const headers: Record<string, string> = {};
      if (passphrase.trim()) {
        headers["x-agent-passphrase"] = passphrase.trim();
      }
      const res = await fetch(
        `${apiBase}/api/content-agent/pr-preview?prNumber=${encodeURIComponent(
          String(prNumber),
        )}`,
        {
          credentials: "include",
          headers,
          cache: "no-store",
        },
      );
      if (!res.ok) return null;
      return (await res.json().catch(() => null)) as PrPreviewState | null;
    },
    [apiBase, passphrase],
  );

  useEffect(() => {
    const activePrNumber = prResult?.prNumber;
    if (!activePrNumber) return;

    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      /* v8 ignore next -- timer cleanup cancels scheduled polls before re-entry */
      if (cancelled) return;
      attempts += 1;
      try {
        const data = await fetchPrPreview(activePrNumber);
        if (cancelled) return;
        if (data) {
          setPrPreview(data);
          if (data.state === "ready" && data.previewUrl && data.checkStatus && data.checkStatus !== "pending") return;
        }
      } catch {
        // Retry transiently while Vercel initializes the preview deployment & GitHub checks run
      }
      /* v8 ignore next -- stops after 24 polling attempts (~2 min) */
      if (!cancelled && attempts < 24) {
        timer = setTimeout(() => void poll(), 5000);
      }
    };

    timer = setTimeout(() => void poll(), 2500);
    return () => {
      cancelled = true;
      /* v8 ignore next -- timer is always assigned immediately before returning */
      if (timer) clearTimeout(timer);
    };
  }, [prResult?.prNumber, fetchPrPreview]);

  async function handleRefreshPreview() {
    /* v8 ignore next -- Refresh button only renders when prResult is set */
    if (!prResult) return;
    setIsCheckingPreview(true);
    try {
      const data = await fetchPrPreview(prResult.prNumber);
      if (data) setPrPreview(data);
    } finally {
      setIsCheckingPreview(false);
    }
  }

  async function runBackendPropose() {
    setError(null);
    setPrResult(null);
    setPrPreview(null);
    setMergeResult(null);
    setConfirmMergePr(false);
    setPreviewApplied(false);
    setProposedPatch(null);
    setProposedData(null);
    setCodeProposal(null);

    if (!instruction.trim()) {
      setError("Enter a plain-English update instruction first.");
      return;
    }
    const hasAuth = authSession?.authenticated || Boolean(passphrase.trim());
    if (!hasAuth) {
      setError(
        authSession?.oauthConfigured
          ? "Please click Sign in with GitHub first."
          : "Enter your owner passphrase to call the backend agent.",
      );
      return;
    }

    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (passphrase.trim()) {
      reqHeaders["x-agent-passphrase"] = passphrase.trim();
    }

    setProposeStage("analyzing");
    try {
      const res = await fetch(`${apiBase}/api/content-agent/propose`, {
        method: "POST",
        credentials: "include",
        headers: reqHeaders,
        body: JSON.stringify({
          instruction: instruction.trim(),
          currentPortfolio: portfolio,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        code?: string;
        patch?: PortfolioPatch;
        updatedPortfolio?: PortfolioData;
        issues?: ValidationIssue[];
        engine?: string;
        model?: string;
      } | null;

      if (res.status === 422 && data?.code === "OUT_OF_CONTENT_SCOPE") {
        // Automatically route UI / styling / component requests to Code / UI Agent
        setProposeStage("code");
        const codeRes = await fetch(`${apiBase}/api/content-agent/code-propose`, {
          method: "POST",
          credentials: "include",
          headers: reqHeaders,
          body: JSON.stringify({
            instruction: instruction.trim(),
          },
        });
        const codeData = (await codeRes.json().catch(() => null)) as
          | (CodeProposal & { error?: string })
          | null;

        if (!codeRes.ok || !codeData?.files?.length) {
          setError(codeData?.error || `Code propose failed (${codeRes.status}).`);
          return;
        }

        setCodeProposal({
          summary: codeData.summary,
          explanation: codeData.explanation,
          files: codeData.files,
          model: codeData.model,
        });
        setEngineUsed(
          codeData.model ? `gemini (${codeData.model})` : "gemini",
        );
        return;
      }

      if (!res.ok || !data?.patch || !data?.updatedPortfolio) {
        setError(data?.error || `Backend propose failed (${res.status}).`);
        return;
      }

      setProposedPatch(data.patch);
      setProposedData(data.updatedPortfolio);
      setIssues(data.issues ?? validatePortfolio(data.updatedPortfolio));
      setEngineUsed(data.model ? `${data.engine} (${data.model})` : data.engine ?? "backend");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach the backend agent API.",
      );
    } finally {
      setProposeStage("idle");
    }
  }

  async function handleOpenCodePr() {
    /* v8 ignore next -- button only renders when codeProposal is set */
    if (!codeProposal) return;
    setError(null);
    setPrResult(null);
    setPrPreview(null);
    setMergeResult(null);
    setConfirmMergePr(false);

    const hasAuth = authSession?.authenticated || Boolean(passphrase.trim());
    if (!hasAuth) {
      setError(
        /* v8 ignore next 2 -- unauthenticated oauth message handled by propose path */
        authSession?.oauthConfigured
          ? "Please click Sign in with GitHub first."
          : "Enter your owner passphrase to open a GitHub PR.",
      );
      return;
    }

    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    /* v8 ignore next -- optional header when passphrase fallback is used */
    if (passphrase.trim()) {
      reqHeaders["x-agent-passphrase"] = passphrase.trim();
    }

    setIsApplyingPr(true);
    try {
      const res = await fetch(`${apiBase}/api/content-agent/code-apply`, {
        method: "POST",
        credentials: "include",
        headers: reqHeaders,
        body: JSON.stringify({
          summary: codeProposal.summary,
          explanation: codeProposal.explanation,
          files: codeProposal.files.map((f) => ({
            path: f.path,
            updatedContent: f.updatedContent,
          })),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        prUrl?: string;
        prNumber?: number;
        branch?: string;
        filesChanged?: string[];
      } | null;

      if (!res.ok || !data?.prUrl || !data?.prNumber || !data?.branch) {
        setError(data?.error || `Code PR creation failed (${res.status}).`);
        return;
      }

      setPrResult({
        prUrl: data.prUrl,
        prNumber: data.prNumber,
        branch: data.branch,
        filesChanged: data.filesChanged,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/content-agent/code-apply.",
      );
    } finally {
      setIsApplyingPr(false);
    }
  }

  function handleApplyLivePreview() {
    /* v8 ignore next -- button only renders when proposedData is set */
    if (!proposedData) return;
    applyDraft(proposedData);
    setPreviewApplied(true);
    setError(null);
  }

  async function handleOpenPr() {
    /* v8 ignore next -- button only renders when proposedPatch is set */
    if (!proposedPatch) return;
    setError(null);
    setPrResult(null);
    setPrPreview(null);
    setMergeResult(null);
    setConfirmMergePr(false);

    /* v8 ignore next 4 -- Approve & Open PR button is disabled when errorCount > 0 */
    if (errorCount > 0) {
      setError("Resolve validation errors before opening a Pull Request.");
      return;
    }
    const hasAuth = authSession?.authenticated || Boolean(passphrase.trim());
    if (!hasAuth) {
      setError(
        /* v8 ignore next 2 -- unauthenticated oauth message handled by propose path */
        authSession?.oauthConfigured
          ? "Please click Sign in with GitHub first."
          : "Enter your owner passphrase to open a GitHub PR.",
      );
      return;
    }

    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (passphrase.trim()) {
      reqHeaders["x-agent-passphrase"] = passphrase.trim();
    }

    setIsApplyingPr(true);
    try {
      const res = await fetch(`${apiBase}/api/content-agent/apply`, {
        method: "POST",
        credentials: "include",
        headers: reqHeaders,
        body: JSON.stringify({
          patch: proposedPatch,
          currentPortfolio: portfolio,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        error?: string;
        prUrl?: string;
        prNumber?: number;
        branch?: string;
      } | null;

      if (!res.ok || !data?.prUrl || !data?.prNumber || !data?.branch) {
        setError(data?.error || `PR creation failed (${res.status}).`);
        return;
      }

      setPrResult({
        prUrl: data.prUrl,
        prNumber: data.prNumber,
        branch: data.branch,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not reach /api/content-agent/apply.",
      );
    } finally {
      setIsApplyingPr(false);
    }
  }

  async function handleMergeAndDeploy() {
    /* v8 ignore next -- Confirm button only renders when prResult is set */
    if (!prResult) return;
    setError(null);
    setConfirmMergePr(false);
    setIsMergingDeploy(true);
    try {
      const res = await fetch(`${apiBase}/api/content-agent/merge-deploy`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prNumber: prResult.prNumber,
          expectedHeadRef: prResult.branch,
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | (Partial<MergeDeployState> & { error?: string })
        | null;

      if (!res.ok || !data?.merged) {
        setError(data?.error || `Merge & Deploy failed (${res.status}).`);
        return;
      }

      setMergeResult({
        merged: true,
        alreadyMerged: Boolean(data.alreadyMerged),
        prNumber: data.prNumber ?? prResult.prNumber,
        prUrl: data.prUrl ?? prResult.prUrl,
        mergeCommitSha: data.mergeCommitSha ?? null,
        deployTriggered: Boolean(data.deployTriggered),
        deployJobId: data.deployJobId ?? null,
        deployState: data.deployState ?? null,
        deployNote: data.deployNote,
        mergedBy: data.mergedBy,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not reach /api/content-agent/merge-deploy.",
      );
    } finally {
      setIsMergingDeploy(false);
    }
  }

  return (
    <div className={embedded ? "space-y-6" : "flex h-full flex-col bg-[#0b1329] text-[var(--fg)]"}>
      <div
        className={`flex items-start justify-between gap-3 ${
          embedded ? "" : "border-b border-[var(--border)] bg-[#0f172a] px-5 py-4"
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--fg)]">
              Site Content &amp; CV Sync Agent
            </h2>
            {isDraftActive && (
              <span className="rounded-full border border-[var(--amber)]/40 bg-[var(--amber-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--amber)]">
                Draft Active
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Describe any content or UI/code update in plain English.
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {/* Top-Right Auth UI */}
          {authSession?.authenticated ? (
            <div className="flex items-center gap-2 rounded-lg border border-[var(--emerald)]/30 bg-[var(--emerald-soft)]/50 px-2.5 py-1.5">
              <span className="font-mono text-[10px] font-bold text-[var(--emerald)]">
                @{authSession.login}
              </span>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="cursor-pointer font-mono text-[10px] text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-2"
              >
                Sign out
              </button>
            </div>
          ) : authSession?.oauthConfigured ? (
            <a
              href={`${apiBase}/api/auth/github`}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)]"
            >
              Sign in with GitHub
            </a>
          ) : null}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Content Agent"
              className="cursor-pointer rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--fg-muted)] hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
            >
              Close
            </button>
          )}
        </div>
      </div>

      <div
        className={`space-y-5 ${
          embedded ? "" : "flex-1 overflow-y-auto bg-[#0a0f1d] px-5 py-4"
        }`}
      >
        {/* Unified Instruction Input */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="agent-instruction"
              className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--cyan)]"
            >
              1. Describe Content or UI / Code Update
            </label>
            <button
              type="button"
              onClick={toggleVoiceMode}
              aria-pressed={isListening}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold transition-colors ${
                isListening
                  ? "border-rose-500/60 bg-rose-500/15 text-rose-300"
                  : "border-[var(--border-strong)] bg-[var(--bg-subtle)] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isListening ? "animate-pulse bg-rose-400" : "bg-[var(--cyan)]"
                }`}
                aria-hidden="true"
              />
              {isListening ? "Stop Listening" : "Voice Input"}
            </button>
          </div>
          <textarea
            id="agent-instruction"
            rows={3}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            placeholder='e.g. "Update my Zscaler role to Principal Engineer" or "Add a hover glow to skill pills" — auto-routes to content or code PR'
            className="w-full rounded-xl border border-[var(--border)] bg-[#0f172a] px-3.5 py-2.5 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--violet)] focus:outline-none"
          />
        </div>

        {/* Owner Auth Fallback (Passphrase) */}
        {!authSession?.authenticated && !authSession?.oauthConfigured && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="agent-passphrase"
                className="block font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]"
              >
                Owner Passphrase{" "}
                <span className="font-normal normal-case text-[var(--fg-subtle)]">
                  (kept in this tab only)
                </span>
              </label>
              {passphrase && (
                <button
                  type="button"
                  onClick={() => updatePassphrase("")}
                  className="cursor-pointer font-mono text-[10px] text-[var(--fg-subtle)] hover:text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>
            <input
              id="agent-passphrase"
              type="password"
              value={passphrase}
              onChange={(e) => updatePassphrase(e.target.value)}
              placeholder="Matches AGENT_PASSPHRASE env var"
              autoComplete="off"
              className="w-full rounded-xl border border-[var(--border)] bg-[#0f172a] px-3.5 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--violet)] focus:outline-none"
            />
          </div>
        )}

        {/* Propose Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void runBackendPropose()}
            disabled={isProposing}
            className="cursor-pointer rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {proposeStage === "code"
              ? "Drafting Code / UI PR…"
              : proposeStage === "analyzing"
                ? "Analyzing…"
                : "Propose Update"}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            {error}
          </div>
        )}

        {/* Code / UI Proposal Review */}
        {codeProposal && (
          <div className="space-y-3 rounded-2xl border border-[var(--border-strong)] bg-[#0f172a] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--cyan)]">
                  2. Review Proposed Code Changes (PR only)
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[var(--fg)]">
                  {codeProposal.summary}
                </p>
                {codeProposal.explanation && (
                  <p className="mt-1 text-xs text-[var(--fg-muted)]">
                    {codeProposal.explanation}
                  </p>
                )}
              </div>
              {engineUsed && (
                <span className="rounded-md border border-[var(--border)] px-2 py-0.5 font-mono text-[10px] text-[var(--fg-subtle)]">
                  {engineUsed}
                </span>
              )}
            </div>

            <div className="space-y-2">
              {codeProposal.files.map((file) => (
                <CodeFilePreview key={file.path} file={file} />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleOpenCodePr()}
                disabled={isApplyingPr}
                className="cursor-pointer rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isApplyingPr ? "Opening Code PR…" : "Approve & Open Code PR"}
              </button>
              <span className="text-[11px] text-[var(--fg-subtle)]">
                Creates a PR branch; never deploys directly to main.
              </span>
            </div>
          </div>
        )}

        {/* Proposed Patch Review */}
        {proposedPatch && (
          <div className="space-y-3 rounded-2xl border border-[var(--border-strong)] bg-[#0f172a] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--cyan)]">
                  2. Review Proposed Patch
                </p>
                <p className="mt-0.5 text-sm font-semibold text-[var(--fg)]">
                  {proposedPatch.summary}
                </p>
              </div>
              {engineUsed && (
                <span className="rounded-md border border-[var(--border)] px-2 py-0.5 font-mono text-[10px] text-[var(--fg-subtle)]">
                  {engineUsed}
                </span>
              )}
            </div>

            <pre className="max-h-48 overflow-auto rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-3 font-mono text-[11px] text-[var(--code-fg)]">
              <code>{JSON.stringify(proposedPatch.operations, null, 2)}</code>
            </pre>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleApplyLivePreview}
                className="cursor-pointer rounded-xl bg-[var(--emerald)]/90 px-4 py-2 text-xs font-bold text-[#052319] hover:bg-[var(--emerald)]"
              >
                {previewApplied ? "Live Preview Updated ✓" : "Apply Live Preview"}
              </button>

              <button
                type="button"
                onClick={() => void handleOpenPr()}
                disabled={isApplyingPr || errorCount > 0}
                className="cursor-pointer rounded-xl bg-[var(--cta-bg)] px-4 py-2 text-xs font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {isApplyingPr ? "Opening PR…" : "Approve & Open PR"}
              </button>

              {previewApplied && (
                <Link
                  href="/"
                  className="rounded-xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--emerald)] hover:opacity-90"
                >
                  View Live Site ↗
                </Link>
              )}
            </div>
          </div>
        )}

        {prResult && (
          <div
            role="status"
            className="space-y-3 rounded-xl border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] p-3.5 text-xs text-[var(--fg)]"
          >
            <div className="space-y-1">
              <p className="font-semibold text-[var(--emerald)]">
                Pull Request #{prResult.prNumber} opened!
              </p>
              <p className="font-mono text-[11px] text-[var(--fg-muted)]">
                Branch: {prResult.branch}
              </p>
              <a
                href={prResult.prUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-block font-mono text-[11px] text-[var(--cyan)] hover:underline"
              >
                {prResult.prUrl}
              </a>
            </div>

            {/* GitHub Actions Build Check Status & Vercel Preview Status */}
            <div className="grid gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg)]/70 p-3 font-mono text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--fg-muted)]">GitHub Build / CI:</span>
                <span
                  className={`inline-flex items-center gap-1.5 font-bold ${
                    prPreview?.checkStatus === "success"
                      ? "text-[var(--emerald)]"
                      : prPreview?.checkStatus === "failure" || prPreview?.checkStatus === "error"
                        ? "text-rose-400"
                        : "text-[var(--amber)]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      prPreview?.checkStatus === "success"
                        ? "bg-[var(--emerald)]"
                        : prPreview?.checkStatus === "failure" || prPreview?.checkStatus === "error"
                          ? "bg-rose-400"
                          : "animate-pulse bg-[var(--amber)]"
                    }`}
                    aria-hidden="true"
                  />
                  {prPreview?.checkStatus === "success"
                    ? "Passing (All checks OK)"
                    : prPreview?.checkStatus === "failure" || prPreview?.checkStatus === "error"
                      ? "Failing (CI check error)"
                      : "Pending (Running CI)"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                <span className="text-[var(--fg-muted)]">Vercel Preview:</span>
                {prPreview?.state === "ready" && prPreview.previewUrl ? (
                  <a
                    href={prPreview.previewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded bg-[var(--cyan)] px-2 py-0.5 font-bold text-[#041d24] hover:opacity-90"
                  >
                    Preview Site ↗
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[var(--cyan)]">
                    <span
                      className="h-2 w-2 animate-pulse rounded-full bg-[var(--cyan)]"
                      aria-hidden="true"
                    />
                    {prPreview?.state === "missing"
                      ? "Waiting for deployment…"
                      : "Building preview…"}
                  </span>
                )}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleRefreshPreview()}
                disabled={isCheckingPreview}
                className="cursor-pointer rounded-md border border-[var(--border)] px-2.5 py-1 font-mono text-[10px] text-[var(--fg-muted)] hover:text-[var(--fg)] disabled:opacity-50"
              >
                {isCheckingPreview ? "Checking status…" : "Refresh Statuses"}
              </button>
            </div>

            {!mergeResult?.deployTriggered && (
              <div className="space-y-2 border-t border-[var(--emerald)]/25 pt-2.5">
                {authSession?.authenticated ? (
                  confirmMergePr ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleMergeAndDeploy()}
                        disabled={isMergingDeploy}
                        className="cursor-pointer rounded-lg bg-[var(--emerald)] px-3.5 py-1.5 text-xs font-bold text-[#052319] hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {/* v8 ignore next 2 -- button disables during merge and unmounts on completion */}
                        {isMergingDeploy
                          ? "Merging & Deploying…"
                          : "Confirm Merge & Deploy"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmMergePr(false)}
                        disabled={isMergingDeploy}
                        className="cursor-pointer rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--fg-muted)] hover:text-[var(--fg)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmMergePr(true)}
                        disabled={isMergingDeploy}
                        className="cursor-pointer rounded-lg bg-[var(--cta-bg)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {/* v8 ignore next 2 -- button disables during merge and unmounts on completion */}
                        {isMergingDeploy
                          ? "Merging & Deploying…"
                          : mergeResult?.merged
                            ? "Retry Deploy Hook"
                            : "Merge PR & Deploy"}
                      </button>
                    </div>
                  )
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled
                      className="cursor-not-allowed rounded-lg border border-[var(--border)] bg-[#0f172a] px-3.5 py-1.5 text-xs font-semibold text-[var(--fg-subtle)] opacity-70"
                    >
                      Merge PR &amp; Deploy
                    </button>
                    <span className="text-[10.5px] text-[var(--fg-muted)]">
                      Sign in with GitHub to merge.
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {mergeResult && (
          <div
            role="status"
            className={`space-y-1 rounded-xl border p-3.5 text-xs ${
              mergeResult.deployTriggered
                ? "border-[var(--cyan)]/40 bg-[var(--cyan-soft)] text-[var(--fg)]"
                : "border-[var(--amber)]/40 bg-[var(--amber-soft)] text-[var(--fg)]"
            }`}
          >
            <p
              className={`font-semibold ${
                mergeResult.deployTriggered
                  ? "text-[var(--cyan)]"
                  : "text-[var(--amber)]"
              }`}
            >
              PR #{mergeResult.prNumber}{" "}
              {mergeResult.alreadyMerged ? "was already merged" : "merged"}
            </p>
            {mergeResult.deployTriggered ? (
              <p className="font-mono text-[11px] text-[var(--emerald)]">
                Vercel deploy triggered
              </p>
            ) : (
              mergeResult.deployNote && (
                <p className="text-[11px] text-[var(--amber)]">
                  {mergeResult.deployNote}
                </p>
              )
            )}
          </div>
        )}

        {/* Deterministic Conflict & Validation Report */}
        <div className="space-y-2 rounded-2xl border border-[var(--border)] bg-[#0f172a] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Conflict &amp; Validation Check
            </p>
            <div className="flex items-center gap-2 font-mono text-[10.5px]">
              <span
                className={
                  errorCount > 0 ? "text-rose-400" : "text-[var(--emerald)]"
                }
              >
                {errorCount} errors
              </span>
              <span className="text-[var(--fg-subtle)]">·</span>
              <span
                className={
                  warningCount > 0
                    ? "text-[var(--amber)]"
                    : "text-[var(--emerald)]"
                }
              >
                {warningCount} warnings
              </span>
            </div>
          </div>

          {issues.length === 0 ? (
            <p className="text-xs text-[var(--emerald)]">
              No conflicts detected.
            </p>
          ) : (
            <ul className="space-y-1.5 text-xs">
              {issues.slice(0, 3).map((issue, idx) => (
                <li
                  key={`${issue.code}-${issue.field}-${idx}`}
                  className={`rounded-lg border px-3 py-2 ${
                    issue.severity === "error"
                      ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
                      : "border-[var(--amber)]/35 bg-[var(--amber-soft)] text-[var(--amber)]"
                  }`}
                >
                  {issue.message}
                </li>
              ))}
              {issues.length > 3 && (
                <li className="px-3 text-[var(--fg-subtle)]">
                  + {issues.length - 3} more issues...
                </li>
              )}
            </ul>
          )}
        </div>

        {isDraftActive && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-3.5 py-2.5 text-xs">
            <span className="text-[var(--amber)]">
              Local runtime draft active.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  discardDraft();
                  setPreviewApplied(false);
                }}
                className="shrink-0 cursor-pointer rounded-lg border border-rose-500/40 px-2.5 py-1 font-semibold text-rose-300 hover:bg-rose-500/10"
              >
                Reset Draft
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function ContentAgentDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="print:hidden pointer-events-none fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="false"
      aria-label="Site Content and CV Sync Agent"
    >
      <div className="pointer-events-auto relative h-full w-full max-w-md border-l border-[var(--border-strong)] bg-[#080e1e] shadow-2xl backdrop-blur-xl">
        <ContentAgentPanel onClose={onClose} />
      </div>
    </div>
  );
}
