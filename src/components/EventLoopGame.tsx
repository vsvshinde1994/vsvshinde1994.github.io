"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import {
  DEFAULT_EVENT_LOOP_CODE,
  generateEventLoopTrace,
  type TraceStep,
} from "@/lib/eventLoopTracer";

type AppMode = "simulator" | "game";

interface TokenItem {
  id: number;
  value: string;
}

interface SavedExample {
  id: string;
  title: string;
  code: string;
  output: string[];
  stepCount: number;
  savedAt: string;
}

const SAVED_EXAMPLES_STORAGE_KEY = "el-visualizer-saved-examples-v1";
const EMPTY_EXAMPLES: SavedExample[] = [];
const savedListeners = new Set<() => void>();
let cachedRawExamples: string | null = null;
let cachedParsedExamples: SavedExample[] = EMPTY_EXAMPLES;

function readSavedExamplesSnapshot(): SavedExample[] {
  /* v8 ignore next -- client-only snapshot; SSR uses getServerSnapshot */
  if (typeof window === "undefined") return EMPTY_EXAMPLES;
  try {
    const raw = window.localStorage.getItem(SAVED_EXAMPLES_STORAGE_KEY);
    if (raw === cachedRawExamples) return cachedParsedExamples;
    cachedRawExamples = raw;
    if (!raw) {
      cachedParsedExamples = EMPTY_EXAMPLES;
      return cachedParsedExamples;
    }
    const parsed: unknown = JSON.parse(raw);
    cachedParsedExamples = Array.isArray(parsed)
      ? (parsed as SavedExample[])
      : EMPTY_EXAMPLES;
    return cachedParsedExamples;
  } catch {
    return EMPTY_EXAMPLES;
  }
}

function writeSavedExamples(next: SavedExample[]) {
  /* v8 ignore next -- client-only mutator */
  if (typeof window === "undefined") return;
  try {
    const raw = JSON.stringify(next);
    window.localStorage.setItem(SAVED_EXAMPLES_STORAGE_KEY, raw);
    cachedRawExamples = raw;
    cachedParsedExamples = next;
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
  savedListeners.forEach((listener) => listener());
}

function subscribeSavedExamples(onStoreChange: () => void) {
  savedListeners.add(onStoreChange);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === SAVED_EXAMPLES_STORAGE_KEY) {
      cachedRawExamples = null;
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    savedListeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

function formatSavedTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  /* v8 ignore next 3 -- defensive guard if Intl formatting throws */
  } catch {
    return "";
  }
}

const LINE_HEIGHT_PX = 23.8; // 13.6px font * 1.75 line-height
const MIN_DELAY_SEC = 0.2;
const MAX_DELAY_SEC = 2.5;
const DEFAULT_DELAY_SEC = 1.1;

function shuffleTokens(items: TokenItem[]): TokenItem[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const LOOP_STATUS_LABELS: Record<TraceStep["phase"], string> = {
  sync: "Running Sync",
  micro: "Draining VIP",
  macro: "Picking Task",
  done: "Complete",
};

function RefreshIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function CrownIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="#fbbf24"
      stroke="#f59e0b"
      strokeWidth="1.2"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M3 18h18l-1.6-10-4.4 4-3-6-3 6-4.4-4L3 18z" />
      <rect x="3" y="19" width="18" height="2" rx="1" fill="#f59e0b" />
    </svg>
  );
}

function BookmarkIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export function EventLoopGame() {
  const [mode, setMode] = useState<AppMode>("simulator");
  const [code, setCode] = useState(DEFAULT_EVENT_LOOP_CODE);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [steps, setSteps] = useState<TraceStep[]>(() => {
    try {
      return generateEventLoopTrace(DEFAULT_EVENT_LOOP_CODE);
    /* v8 ignore next 3 -- DEFAULT_EVENT_LOOP_CODE is statically valid */
    } catch {
      return [];
    }
  });
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [stepDelaySec, setStepDelaySec] = useState(DEFAULT_DELAY_SEC);
  const [scrollTop, setScrollTop] = useState(0);

  // Predict & Play state
  const [actualLogs, setActualLogs] = useState<string[]>([]);
  const [poolTokens, setPoolTokens] = useState<TokenItem[]>([]);
  const [predictedTokens, setPredictedTokens] = useState<TokenItem[]>([]);
  const [roundChecked, setRoundChecked] = useState(false);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [rounds, setRounds] = useState(0);

  // Saved examples state (persisted in localStorage via useSyncExternalStore)
  const savedExamples = useSyncExternalStore(
    subscribeSavedExamples,
    readSavedExamplesSnapshot,
    () => EMPTY_EXAMPLES,
  );
  const [isSaveOpen, setIsSaveOpen] = useState(false);
  const [saveTitle, setSaveTitle] = useState("");
  const [justSaved, setJustSaved] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const saveInputRef = useRef<HTMLInputElement>(null);
  const savedTimerRef = useRef<number | null>(null);

  const currentStep = steps[stepIndex] ?? null;
  const lineCount = useMemo(() => Math.max(1, code.split("\n").length), [code]);

  const compileCode = useCallback((source: string) => {
    try {
      const traced = generateEventLoopTrace(source);
      setTraceError(null);
      setSteps(traced);
      setStepIndex(0);
      return traced;
    } catch (err) {
      /* v8 ignore next -- generateEventLoopTrace always throws Error instances */
      setTraceError(err instanceof Error ? err.message : String(err));
      setSteps([]);
      setStepIndex(0);
      return null;
    }
  }, []);

  const setupGameRound = useCallback(
    (source: string) => {
      const traced = compileCode(source);
      setRoundChecked(false);
      setPredictedTokens([]);

      if (!traced || traced.length === 0) {
        setActualLogs([]);
        setPoolTokens([]);
        return;
      }

      const logs = traced[traced.length - 1].consoleLogs.slice();
      let shuffled = shuffleTokens(logs.map((value, id) => ({ id, value })));
      if (
        shuffled.length > 2 &&
        shuffled.every((t, i) => t.value === logs[i])
      ) {
        shuffled = shuffled.slice().reverse();
      }
      setActualLogs(logs);
      setPoolTokens(shuffled);
    },
    [compileCode],
  );

  // Auto-play timer using exact seconds delay from slider
  useEffect(() => {
    if (!isPlaying || mode !== "simulator" || steps.length === 0) return;
    const intervalMs = Math.max(150, Math.round(stepDelaySec * 1000));
    const id = window.setInterval(() => {
      setStepIndex((prev) => {
        if (prev >= steps.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, intervalMs);

    return () => window.clearInterval(id);
  }, [isPlaying, mode, stepDelaySec, steps.length]);

  const syncScroll = () => {
    const editor = editorRef.current;
    /* v8 ignore next -- ref is always attached when scroll event fires */
    if (!editor) return;
    setScrollTop(editor.scrollTop);
    /* v8 ignore next -- gutter ref is rendered alongside editor */
    if (gutterRef.current) {
      gutterRef.current.scrollTop = editor.scrollTop;
    }
  };

  const handleCodeChange = (nextCode: string) => {
    setIsPlaying(false);
    setCode(nextCode);
    if (mode === "game") {
      setupGameRound(nextCode);
    }
  };

  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== "Tab") return;
    e.preventDefault();
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;

    let nextValue = code;
    let nextStart = start;
    let nextEnd = end;

    if (e.shiftKey) {
      const lineStart = code.lastIndexOf("\n", start - 1) + 1;
      if (code.slice(lineStart, lineStart + 2) === "  ") {
        nextValue = code.slice(0, lineStart) + code.slice(lineStart + 2);
        nextStart = Math.max(lineStart, start - 2);
        nextEnd = Math.max(lineStart, end - 2);
      }
    } else {
      nextValue = code.slice(0, start) + "  " + code.slice(end);
      nextStart = nextEnd = start + 2;
    }

    handleCodeChange(nextValue);
    requestAnimationFrame(() => {
      if (editorRef.current) {
        editorRef.current.selectionStart = nextStart;
        editorRef.current.selectionEnd = nextEnd;
      }
    });
  };

  const handleRunLoadCode = () => {
    setIsPlaying(false);
    if (mode === "simulator") {
      compileCode(code);
    } else {
      setupGameRound(code);
    }
  };

  const handleModeSwitch = (nextMode: AppMode) => {
    setIsPlaying(false);
    setMode(nextMode);
    if (nextMode === "simulator") {
      compileCode(code);
    } else {
      setupGameRound(code);
    }
  };

  const handleAutoPlayToggle = () => {
    if (isPlaying) {
      setIsPlaying(false);
      return;
    }
    if (steps.length === 0) {
      const traced = compileCode(code);
      /* v8 ignore next -- compileCode only returns non-empty traces on success */
      if (!traced || traced.length === 0) return;
    } else if (stepIndex >= steps.length - 1) {
      setStepIndex(0);
    }
    setIsPlaying(true);
  };

  const handleCheckAnswer = () => {
    /* v8 ignore next -- Check Answer button is disabled when guard is true */
    if (roundChecked || predictedTokens.length !== actualLogs.length) return;
    setRoundChecked(true);
    setRounds((r) => r + 1);

    const isCorrect = predictedTokens.every(
      (tok, idx) => tok.value === actualLogs[idx],
    );
    if (isCorrect) {
      setScore((s) => s + 10);
      setStreak((s) => s + 1);
    } else {
      setStreak(0);
    }
  };

  const handleWatchTrace = () => {
    setMode("simulator");
    const traced = compileCode(code);
    /* v8 ignore next -- Watch Trace button only appears after a traced round */
    if (traced && traced.length > 0) {
      setStepIndex(0);
      setIsPlaying(true);
    }
  };

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const handleOpenSave = () => {
    if (isSaveOpen) {
      setIsSaveOpen(false);
      return;
    }
    const defaultTitle = `Example ${savedExamples.length + 1}`;
    setSaveTitle(defaultTitle);
    setIsSaveOpen(true);
    requestAnimationFrame(() => {
      saveInputRef.current?.focus();
      saveInputRef.current?.select();
    });
  };

  const handleConfirmSave = () => {
    const traced = compileCode(code);
    if (!traced || traced.length === 0) return;

    const finalOutput = traced[traced.length - 1].consoleLogs.slice();
    const trimmedTitle =
      saveTitle.trim() || `Example ${savedExamples.length + 1}`;
    const entry: SavedExample = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmedTitle,
      code,
      output: finalOutput,
      stepCount: Math.max(0, traced.length - 1),
      savedAt: new Date().toISOString(),
    };

    writeSavedExamples([entry, ...savedExamples]);
    setIsSaveOpen(false);
    setSaveTitle("");
    setJustSaved(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setJustSaved(false);
    }, 1800);
  };

  const handleLoadSaved = (example: SavedExample, targetMode: AppMode) => {
    setIsPlaying(false);
    setIsSaveOpen(false);
    setCode(example.code);
    setMode(targetMode);
    if (targetMode === "simulator") {
      compileCode(example.code);
    } else {
      setupGameRound(example.code);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteSaved = (id: string) => {
    writeSavedExamples(savedExamples.filter((ex) => ex.id !== id));
  };

  const handleClearAllSaved = () => {
    writeSavedExamples([]);
  };

  const isPredictionCorrect =
    roundChecked &&
    predictedTokens.every((tok, idx) => tok.value === actualLogs[idx]);

  const activeLine = mode === "simulator" ? (currentStep?.line ?? null) : null;
  const activeZone =
    mode === "simulator" ? (currentStep?.highlightZone ?? null) : null;

  const sliderPercent =
    ((stepDelaySec - MIN_DELAY_SEC) / (MAX_DELAY_SEC - MIN_DELAY_SEC)) * 100;

  const loopStatusText =
    stepIndex === 0 || !currentStep
      ? "Monitoring"
      : LOOP_STATUS_LABELS[currentStep.phase];

  return (
    <div className="min-h-screen bg-[#060913] text-slate-100">
      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#080c17]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1560px] flex-wrap items-center justify-between gap-4 px-5 py-3 sm:px-7">
          <div className="flex min-w-0 items-center gap-3.5">
            <Link
              href="/"
              title="Back to portfolio"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#60a5fa] via-[#818cf8] to-[#c084fc] text-white shadow-[0_0_20px_rgba(129,140,248,0.4)] transition-transform hover:scale-105"
            >
              <RefreshIcon className={isPlaying ? "animate-spin" : ""} />
            </Link>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="text-[17px] font-bold tracking-tight text-white">
                  JS Event Loop Visualizer
                </h1>
                <span className="rounded-full border border-[#6d4aff]/50 bg-[#1e1738] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#b99eff]">
                  Interview Prep
                </span>
              </div>
              <p className="truncate text-[12px] text-[#7c8aa5]">
                Sync vs Microtasks (VIP) vs Macrotasks — visual &amp; interactive
              </p>
            </div>
          </div>

          <div
            className="inline-flex items-center gap-1 rounded-xl border border-[#22304a] bg-[#0b1120] p-1"
            role="tablist"
            aria-label="Event Loop mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "simulator"}
              onClick={() => handleModeSwitch("simulator")}
              className={`cursor-pointer rounded-lg px-4 py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === "simulator"
                  ? "bg-[#2563eb] text-white shadow-[0_0_16px_rgba(37,99,235,0.45)]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              Simulator Mode
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "game"}
              onClick={() => handleModeSwitch("game")}
              className={`cursor-pointer rounded-lg px-4 py-1.5 text-[12.5px] font-semibold transition-all ${
                mode === "game"
                  ? "bg-[#2563eb] text-white shadow-[0_0_16px_rgba(37,99,235,0.45)]"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              Predict &amp; Play
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1560px] space-y-4 px-5 py-4 sm:px-7">
        {/* Step Narrative Banner (Simulator Mode) */}
        {mode === "simulator" ? (
          <div className="flex items-center gap-3.5 rounded-2xl border border-[#1a253b] bg-[#0b1120] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#3b82f6]/50 bg-[#172f66] font-mono text-sm font-bold text-[#93c5fd]">
              {stepIndex}
            </span>
            <p className="text-[14px] text-slate-200">
              {stepIndex === 0 ? (
                <>
                  Click <strong className="font-bold text-white">Next Step</strong>{" "}
                  or <strong className="font-bold text-white">Auto Play</strong>{" "}
                  to trace your code step by step.
                </>
              ) : (
                /* v8 ignore next -- fallback only shown if stepIndex > 0 with null step */
                currentStep?.explanation ??
                "Edit your JavaScript and click Run / Load Code."
              )}
            </p>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#1a253b] bg-[#0b1120] px-4 py-3 shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
            <p className="text-[13.5px] text-slate-200">
              <strong className="font-bold text-white">Predict &amp; Play:</strong>{" "}
              Read the code on the left and select the exact order{" "}
              <code className="rounded bg-white/[0.06] px-1.5 py-0.5 font-mono text-xs text-emerald-300">
                console.log()
              </code>{" "}
              will execute.
            </p>
            <div className="inline-flex items-center gap-4 rounded-full border border-[#22304a] bg-[#080d18] px-4 py-1 font-mono text-xs text-slate-400">
              <span>
                Score: <strong className="text-emerald-400">{score}</strong>
              </span>
              <span>
                Streak: <strong className="text-amber-400">{streak}</strong>
              </span>
              <span>
                Rounds: <strong className="text-white">{rounds}</strong>
              </span>
            </div>
          </div>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 items-stretch gap-4 lg:grid-cols-[minmax(430px,34%)_minmax(0,1fr)]">
          {/* Left Unified Code Editor Card */}
          <section
            aria-label="JavaScript Code Editor"
            className="flex flex-col overflow-hidden rounded-2xl border border-[#1c2840] bg-[#090e1b] shadow-[0_14px_38px_rgba(0,0,0,0.4)]"
          >
            {/* macOS Window Chrome Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#19243a] bg-[#0d1424] px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
                  <span className="h-3 w-3 rounded-full bg-[#ff5f57]" />
                  <span className="h-3 w-3 rounded-full bg-[#febc2e]" />
                  <span className="h-3 w-3 rounded-full bg-[#28c840]" />
                </span>
                <span className="ml-1 truncate font-mono text-[12px] font-medium text-slate-300">
                  custom-script.js
                </span>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenSave}
                  title="Save this script to Saved Examples"
                  className={`inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
                    justSaved
                      ? "border-[#34d399]/60 bg-[#0b2e24] text-[#6ee7b7]"
                      : isSaveOpen
                        ? "border-[#3b82f6]/60 bg-[#172f66] text-blue-200"
                        : "border-[#24324c] bg-[#131c2e] text-slate-200 hover:bg-[#1a263e] hover:text-white"
                  }`}
                >
                  <BookmarkIcon />
                  {justSaved ? "Saved!" : "Save"}
                </button>
                <button
                  type="button"
                  onClick={handleRunLoadCode}
                  className="cursor-pointer whitespace-nowrap rounded-lg bg-[#16b888] px-3 py-1.5 text-[11.5px] font-bold text-[#052319] transition-colors hover:bg-[#20cc98]"
                >
                  &#9654; Run / Load Code
                </button>
              </div>
            </div>

            {isSaveOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleConfirmSave();
                }}
                className="flex items-center gap-2 border-b border-[#19243a] bg-[#0f1729] px-3.5 py-2"
              >
                <input
                  ref={saveInputRef}
                  type="text"
                  value={saveTitle}
                  onChange={(e) => setSaveTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setIsSaveOpen(false);
                    }
                  }}
                  placeholder="Name this example..."
                  aria-label="Example title"
                  maxLength={60}
                  className="min-w-0 flex-1 rounded-lg border border-[#2a3b5c] bg-[#080d18] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[#3b82f6] focus:outline-none"
                />
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-[#2563eb] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#3b82f6]"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setIsSaveOpen(false)}
                  className="cursor-pointer rounded-lg border border-[#24324c] px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white"
                >
                  Cancel
                </button>
              </form>
            )}

            {/* Editable Code Body */}
            <div className="relative grid min-h-[390px] flex-1 grid-cols-[44px_1fr] overflow-hidden bg-[#080d18]">
              <div
                ref={gutterRef}
                aria-hidden="true"
                className="overflow-hidden py-4 pr-2 text-right font-mono text-[13.6px] leading-[1.75] text-[#4b5b76] select-none"
              >
                {Array.from({ length: lineCount }, (_, idx) => {
                  const n = idx + 1;
                  const isActive = activeLine === n && stepIndex > 0;
                  return (
                    <div
                      key={n}
                      className={
                        isActive
                          ? "border-l-2 border-cyan-400 bg-cyan-400/10 pr-1.5 font-bold text-cyan-300"
                          : "border-l-2 border-transparent pr-1.5"
                      }
                    >
                      {n}
                    </div>
                  );
                })}
              </div>

              <div className="relative h-full w-full overflow-hidden">
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-x-0 h-[23.8px] border-y border-cyan-400/20 bg-cyan-400/10 transition-all duration-150 ${
                    activeLine && stepIndex > 0 ? "opacity-100" : "opacity-0"
                  }`}
                  style={{
                    transform:
                      activeLine && stepIndex > 0
                        ? `translateY(${16 + (activeLine - 1) * LINE_HEIGHT_PX - scrollTop}px)`
                        : "translateY(0)",
                  }}
                />
                <textarea
                  ref={editorRef}
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  onKeyDown={handleEditorKeyDown}
                  onScroll={syncScroll}
                  spellCheck={false}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  aria-label="Editable JavaScript code"
                  className="relative z-10 h-full w-full resize-none overflow-auto bg-transparent px-3 py-4 font-mono text-[13.6px] leading-[1.75] whitespace-pre text-[#e4ecf8] caret-cyan-400 outline-none selection:bg-blue-500/30"
                />
              </div>
            </div>

            {traceError && (
              <div
                role="alert"
                className="border-t border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs whitespace-pre-wrap text-rose-200"
              >
                Error: {traceError}
              </div>
            )}

            {/* Playback Controls Footer */}
            {mode === "simulator" && (
              <div className="space-y-3 border-t border-[#19243a] bg-[#0b1120] px-4 py-3.5">
                <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
                  <button
                    type="button"
                    disabled={stepIndex <= 0}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex((i) => Math.max(0, i - 1));
                    }}
                    className="cursor-pointer whitespace-nowrap rounded-xl border border-[#24324c] bg-[#131c2e] px-3 py-2 text-[12.5px] font-semibold text-slate-300 transition-colors hover:bg-[#1a263e] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    &lsaquo; Prev
                  </button>

                  <button
                    type="button"
                    disabled={steps.length === 0 || stepIndex >= steps.length - 1}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                    }}
                    className="cursor-pointer whitespace-nowrap rounded-xl bg-[#2563eb] px-3.5 py-2 text-[12.5px] font-bold text-white shadow-[0_0_18px_rgba(37,99,235,0.42)] transition-colors hover:bg-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-45 disabled:shadow-none"
                  >
                    Next Step &rsaquo;
                  </button>

                  <button
                    type="button"
                    onClick={handleAutoPlayToggle}
                    className="cursor-pointer whitespace-nowrap rounded-xl border border-[#24324c] bg-[#131c2e] px-3 py-2 text-[12.5px] font-semibold text-slate-200 transition-colors hover:bg-[#1a263e] hover:text-white"
                  >
                    {isPlaying ? "❚❚ Pause" : "▶ Auto Play"}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex(0);
                    }}
                    className="cursor-pointer whitespace-nowrap rounded-xl border border-[#24324c] bg-[#131c2e] px-3 py-2 text-[12.5px] font-semibold text-slate-200 transition-colors hover:bg-[#1a263e] hover:text-white"
                  >
                    &#8634; Reset
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <label
                    htmlFor="el-speed-slider"
                    className="shrink-0 text-[12px] font-medium text-slate-400"
                  >
                    Speed:
                  </label>
                  <input
                    id="el-speed-slider"
                    type="range"
                    min={MIN_DELAY_SEC}
                    max={MAX_DELAY_SEC}
                    step={0.1}
                    value={stepDelaySec}
                    onChange={(e) => setStepDelaySec(Number(e.target.value))}
                    className="el-speed-slider w-full cursor-pointer"
                    style={{
                      background: `linear-gradient(to right, #3b82f6 0%, #3b82f6 ${sliderPercent}%, #f1f5f9 ${sliderPercent}%, #f1f5f9 100%)`,
                    }}
                  />
                  <span className="min-w-[34px] text-right font-mono text-[12px] font-medium tabular-nums text-slate-300">
                    {stepDelaySec.toFixed(1)}s
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Right Runtime Stage */}
          <section className="flex flex-col gap-3.5">
            {mode === "simulator" ? (
              <>
                {/* Top Row: Call Stack | Event Loop | Web APIs */}
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[minmax(0,1fr)_136px_minmax(0,1fr)]">
                  {/* Call Stack */}
                  <div
                    className={`flex flex-col overflow-hidden rounded-2xl border bg-[#0b1120] transition-all ${
                      activeZone === "stack"
                        ? "border-[#3b82f6]/80 shadow-[0_0_22px_rgba(59,130,246,0.22)]"
                        : "border-[#1d3258]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#1b2f52] bg-gradient-to-r from-[#0e1b35] to-[#0b1427] px-4 py-2.5">
                      <span className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-[#7db4ff]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#60a5fa] shadow-[0_0_8px_#60a5fa]" />
                        Call Stack (LIFO)
                      </span>
                      <span className="text-[11px] font-medium text-[#5c82c2]">
                        Single Thread
                      </span>
                    </div>

                    <div className="flex min-h-[210px] flex-1 flex-col-reverse justify-start gap-2 p-3.5">
                      {!currentStep || currentStep.callStack.length === 0 ? (
                        <div className="m-auto text-[12.5px] italic text-[#52627e]">
                          Stack is empty
                        </div>
                      ) : (
                        currentStep.callStack.map((frame, i) => {
                          const isTop = i === currentStep.callStack.length - 1;
                          return (
                            <div
                              key={`${frame.label}-${i}`}
                              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono text-xs transition-all ${
                                isTop
                                  ? "border-[#60a5fa]/70 bg-[#1d3a70]/70 text-white shadow-[0_0_12px_rgba(59,130,246,0.25)]"
                                  : "border-[#2a4370] bg-[#122244]/70 text-blue-200"
                              }`}
                            >
                              <span className="truncate">{frame.label}</span>
                              <span className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-blue-200/80">
                                {/* v8 ignore next 2 -- all emitted stack frames include a line number */}
                                {frame.line ? `L${frame.line}` : frame.kind}
                              </span>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Center Event Loop Card */}
                  <div className="flex min-h-[140px] flex-col items-center justify-center gap-3 rounded-2xl border border-[#1d2a42] bg-[#0c1222] px-3 py-5 text-center shadow-[0_8px_24px_rgba(0,0,0,0.3)]">
                    <div
                      className={`flex h-11 w-11 items-center justify-center rounded-full border bg-[#131c30] text-slate-300 transition-colors ${
                        currentStep?.phase === "micro" && stepIndex > 0
                          ? "border-[#a855f7]/70 text-[#c4b5fd] shadow-[0_0_16px_rgba(168,85,247,0.3)]"
                          : currentStep?.phase === "macro" && stepIndex > 0
                            ? "border-[#2dd4bf]/70 text-[#5eead4] shadow-[0_0_16px_rgba(45,212,191,0.3)]"
                            : currentStep?.phase === "done"
                              ? "border-[#10b981]/70 text-[#6ee7b7]"
                              : "border-[#2e3c57]"
                      }`}
                    >
                      <RefreshIcon
                        className={
                          isPlaying && currentStep?.phase !== "done"
                            ? "animate-spin"
                            : ""
                        }
                      />
                    </div>
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-slate-400">
                        Event Loop
                      </div>
                      <div className="mt-0.5 text-[12.5px] font-bold text-white">
                        {loopStatusText}
                      </div>
                    </div>
                  </div>

                  {/* Web APIs / Timers */}
                  <div
                    className={`flex flex-col overflow-hidden rounded-2xl border bg-[#0b1120] transition-all ${
                      activeZone === "webapis"
                        ? "border-[#fb923c]/80 shadow-[0_0_22px_rgba(251,146,60,0.22)]"
                        : "border-[#4c2e1c]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 border-b border-[#442819] bg-gradient-to-r from-[#2c1910] to-[#12111d] px-4 py-2.5">
                      <span className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-[#fdba74]">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#fb923c] shadow-[0_0_8px_#fb923c]" />
                        Web APIs / Timers
                      </span>
                      <span className="text-[11px] font-medium text-[#b88356]">
                        Browser Threads
                      </span>
                    </div>

                    <div className="flex min-h-[210px] flex-1 flex-col gap-2 p-3.5">
                      {!currentStep || currentStep.webApis.length === 0 ? (
                        <div className="m-auto text-[12.5px] italic text-[#52627e]">
                          No active timers
                        </div>
                      ) : (
                        currentStep.webApis.map((api) => (
                          <div
                            key={api.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#fb923c]/45 bg-[#3b1f10]/55 px-3 py-2 font-mono text-xs text-orange-200"
                          >
                            <span className="truncate">{api.label}</span>
                            <span className="shrink-0 rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-orange-300">
                              {api.delay}ms
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Microtask Queue (VIP Lane) */}
                <div
                  className={`overflow-hidden rounded-2xl border bg-[#0b1120] transition-all ${
                    activeZone === "microtasks"
                      ? "border-[#a855f7] shadow-[0_0_32px_rgba(168,85,247,0.42)]"
                      : "border-[#7c3aed]/70 shadow-[0_0_24px_rgba(139,92,246,0.22)]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#6d28d9]/40 bg-gradient-to-r from-[#28144a] via-[#1c1338] to-[#17112e] px-4 py-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <CrownIcon />
                      <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#d8b4fe]">
                        Microtask Queue
                      </span>
                      <span className="rounded-full border border-[#f59e0b]/55 bg-[#362614] px-2.5 py-0.5 text-[10.5px] font-bold text-[#fbbf24]">
                        VIP LANE — Drains First!
                      </span>
                    </div>
                    <span className="font-mono text-[11px] text-[#a78bfa]">
                      Promise.then &middot; await &middot; queueMicrotask
                    </span>
                  </div>

                  <div className="flex min-h-[78px] flex-wrap items-center gap-2.5 px-4 py-3">
                    {!currentStep || currentStep.microtasks.length === 0 ? (
                      <span className="text-[12.5px] italic text-[#52627e]">
                        Queue is empty
                      </span>
                    ) : (
                      currentStep.microtasks.map((task, i) => (
                        <div
                          key={`${task.label}-${i}`}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#a855f7]/55 bg-[#2e1a52]/70 px-3 py-2 font-mono text-xs text-purple-100 shadow-[0_0_12px_rgba(168,85,247,0.18)]"
                        >
                          <span>{task.label}</span>
                          <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-purple-300">
                            {task.kind}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Macrotask Queue (Task Queue) */}
                <div
                  className={`overflow-hidden rounded-2xl border bg-[#0b1120] transition-all ${
                    activeZone === "macrotasks"
                      ? "border-[#2dd4bf]/90 shadow-[0_0_24px_rgba(45,212,191,0.28)]"
                      : "border-[#145e66]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0f5860]/60 bg-gradient-to-r from-[#0a2c32] via-[#0b1f29] to-[#0a1a26] px-4 py-2.5">
                    <span className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-[#5eead4]">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#2dd4bf] shadow-[0_0_8px_#2dd4bf]" />
                      Macrotask Queue (Task Queue)
                    </span>
                    <span className="font-mono text-[11px] text-[#4fb5af]">
                      setTimeout &middot; setInterval &middot; I/O
                    </span>
                  </div>

                  <div className="flex min-h-[78px] flex-wrap items-center gap-2.5 px-4 py-3">
                    {!currentStep || currentStep.macrotasks.length === 0 ? (
                      <span className="text-[12.5px] italic text-[#52627e]">
                        Queue is empty
                      </span>
                    ) : (
                      currentStep.macrotasks.map((task, i) => (
                        <div
                          key={`${task.label}-${i}`}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#2dd4bf]/50 bg-[#0d353c]/70 px-3 py-2 font-mono text-xs text-teal-100"
                        >
                          <span>{task.label}</span>
                          <span className="rounded bg-black/30 px-1.5 py-0.5 text-[10px] text-teal-300">
                            {task.delay}ms
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Console Output */}
                <div
                  className={`overflow-hidden rounded-2xl border bg-[#060b14] transition-all ${
                    activeZone === "console"
                      ? "border-[#34d399]/80 shadow-[0_0_22px_rgba(52,211,153,0.22)]"
                      : "border-[#164a38]"
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-[#114231] bg-gradient-to-r from-[#07261e] to-[#081617] px-4 py-2.5">
                    <span className="flex items-center gap-2 text-[11.5px] font-bold uppercase tracking-wider text-[#6ee7b7]">
                      <span className="font-mono text-[12px] font-extrabold text-[#34d399]">
                        &gt;_
                      </span>
                      Console Output
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {currentStep?.consoleLogs.length ?? 0} logs
                    </span>
                  </div>

                  <div className="flex min-h-[68px] flex-wrap items-center gap-2.5 bg-[#050a12] px-4 py-3">
                    {!currentStep || currentStep.consoleLogs.length === 0 ? (
                      <span className="font-mono text-[12.5px] italic text-[#4c5b75]">
                        Waiting for console.log()...
                      </span>
                    ) : (
                      currentStep.consoleLogs.map((log, i) => (
                        <span
                          key={`${log}-${i}`}
                          className="inline-flex items-center gap-2 rounded-lg border border-[#34d399]/45 bg-[#0b2e24] px-3 py-1.5 font-mono text-sm font-bold text-[#6ee7b7]"
                        >
                          <span className="text-[10px] font-medium text-[#6ee7b7]/60">
                            #{i + 1}
                          </span>
                          {log}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              /* Predict & Play View */
              <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-[#7c3aed]/60 bg-[#0b1120] shadow-[0_0_24px_rgba(139,92,246,0.18)]">
                <div className="flex items-center justify-between border-b border-[#6d28d9]/40 bg-gradient-to-r from-[#28144a] via-[#1c1338] to-[#17112e] px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <CrownIcon />
                    <span className="text-[11.5px] font-bold uppercase tracking-wider text-[#d8b4fe]">
                      Predict the Output Order
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-[#a78bfa]">
                    {actualLogs.length} logs
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-between gap-6 p-5">
                  <div className="space-y-5">
                    <div>
                      <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        <span>Your Prediction (click chip to remove)</span>
                        <span>
                          {predictedTokens.length} / {actualLogs.length}
                        </span>
                      </div>
                      <div className="flex min-h-[68px] flex-wrap items-center gap-2.5 rounded-xl border border-[#1d3258] bg-[#060b14] p-3.5">
                        {predictedTokens.length === 0 ? (
                          <span className="font-mono text-xs italic text-[#4c5b75]">
                            Click tokens below in the order console.log() runs...
                          </span>
                        ) : (
                          predictedTokens.map((tok, idx) => {
                            const isMatch = tok.value === actualLogs[idx];
                            const colorClass = roundChecked
                              ? isMatch
                                ? "border-[#34d399]/60 bg-[#0b2e24] text-[#6ee7b7]"
                                : "border-rose-400/60 bg-rose-500/15 text-rose-200"
                              : "border-[#3b82f6]/55 bg-[#172f66]/70 text-blue-100 hover:border-rose-400/60 hover:bg-rose-500/15";
                            return (
                              <button
                                key={tok.id}
                                type="button"
                                disabled={roundChecked}
                                onClick={() => {
                                  setPredictedTokens((prev) =>
                                    prev.filter((_, i) => i !== idx),
                                  );
                                  setPoolTokens((prev) => [...prev, tok]);
                                }}
                                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3.5 py-2 font-mono text-sm font-bold transition-colors disabled:cursor-default ${colorClass}`}
                              >
                                <span className="text-[10px] font-medium opacity-70">
                                  #{idx + 1}
                                </span>
                                {tok.value}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-slate-400">
                        <span>Available Output Tokens (shuffled)</span>
                        <button
                          type="button"
                          disabled={roundChecked || poolTokens.length < 2}
                          onClick={() =>
                            setPoolTokens((prev) => shuffleTokens(prev))
                          }
                          className="cursor-pointer rounded-md border border-[#24324c] bg-[#131c2e] px-2.5 py-1 text-[10.5px] font-semibold text-slate-300 hover:text-white disabled:opacity-40"
                        >
                          &#8644; Shuffle
                        </button>
                      </div>
                      <div className="flex min-h-[68px] flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#2c3f63] bg-[#060b14] p-3.5">
                        {poolTokens.length === 0 ? (
                          <span className="font-mono text-xs italic text-[#4c5b75]">
                            {actualLogs.length === 0
                              ? "Add console.log() calls in the editor to play."
                              : "All tokens placed — click Check Answer!"}
                          </span>
                        ) : (
                          poolTokens.map((tok, idx) => (
                            <button
                              key={tok.id}
                              type="button"
                              disabled={roundChecked}
                              onClick={() => {
                                setPoolTokens((prev) =>
                                  prev.filter((_, i) => i !== idx),
                                );
                                setPredictedTokens((prev) => [...prev, tok]);
                              }}
                              className="cursor-pointer rounded-lg border border-[#2a3c5e] bg-[#131d31] px-4 py-2 font-mono text-sm font-bold text-slate-100 transition-all hover:-translate-y-0.5 hover:border-[#a855f7]/70 hover:bg-[#2a194b] disabled:opacity-40"
                            >
                              {tok.value}
                            </button>
                          ))
                        )}
                      </div>
                    </div>

                    {roundChecked && (
                      <div
                        role="status"
                        className={`space-y-3 rounded-xl border p-4 ${
                          isPredictionCorrect
                            ? "border-[#34d399]/50 bg-[#07261e]/80"
                            : "border-rose-500/45 bg-rose-500/10"
                        }`}
                      >
                        <div>
                          <h3
                            className={`text-sm font-bold ${
                              isPredictionCorrect
                                ? "text-[#6ee7b7]"
                                : "text-rose-300"
                            }`}
                          >
                            {isPredictionCorrect
                              ? "Spot on! +10 points"
                              : "Not quite — compare your order below"}
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-300">
                            {isPredictionCorrect
                              ? "You nailed the exact Event Loop order (sync → microtasks VIP lane → macrotasks)."
                              : "Remember: all sync code runs first, then the entire Microtask Queue drains before the next Macrotask."}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-14 font-mono text-[11px] text-slate-400">
                            Yours:
                          </span>
                          {predictedTokens.map((t, i) => (
                            <span
                              key={`y-${t.id}`}
                              className={`rounded-md border px-2.5 py-0.5 font-mono text-xs font-bold ${
                                t.value === actualLogs[i]
                                  ? "border-[#34d399]/45 bg-[#0b2e24] text-[#6ee7b7]"
                                  : "border-rose-400/45 bg-rose-500/15 text-rose-300"
                              }`}
                            >
                              {t.value}
                            </span>
                          ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-14 font-mono text-[11px] text-slate-400">
                            Actual:
                          </span>
                          {actualLogs.map((val, i) => (
                            <span
                              key={`a-${val}-${i}`}
                              className="rounded-md border border-[#34d399]/45 bg-[#0b2e24] px-2.5 py-0.5 font-mono text-xs font-bold text-[#6ee7b7]"
                            >
                              {val}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 border-t border-[#1c2840] pt-4">
                    <button
                      type="button"
                      disabled={
                        roundChecked ||
                        actualLogs.length === 0 ||
                        predictedTokens.length !== actualLogs.length
                      }
                      onClick={handleCheckAnswer}
                      className="cursor-pointer rounded-xl bg-[#2563eb] px-4 py-2 text-xs font-bold text-white shadow-[0_0_16px_rgba(37,99,235,0.4)] hover:bg-[#3b82f6] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
                    >
                      Check Answer
                    </button>
                    <button
                      type="button"
                      disabled={roundChecked || predictedTokens.length === 0}
                      onClick={() => {
                        setPoolTokens((prev) =>
                          shuffleTokens([...prev, ...predictedTokens]),
                        );
                        setPredictedTokens([]);
                      }}
                      className="cursor-pointer rounded-xl border border-[#24324c] bg-[#131c2e] px-3.5 py-2 text-xs font-semibold text-slate-300 hover:text-white disabled:opacity-40"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => setupGameRound(code)}
                      className="cursor-pointer rounded-xl bg-[#16b888] px-3.5 py-2 text-xs font-bold text-[#052319] hover:bg-[#20cc98]"
                    >
                      Reset Round
                    </button>

                    {roundChecked && (
                      <button
                        type="button"
                        onClick={handleWatchTrace}
                        className="ml-auto cursor-pointer rounded-xl border border-[#a855f7]/60 bg-[#2e1a52]/70 px-4 py-2 text-xs font-bold text-purple-200 hover:bg-[#3d236b]"
                      >
                        Watch Step-by-Step &rarr;
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* Saved Examples Panel */}
        <section
          aria-label="Saved Examples"
          className="overflow-hidden rounded-2xl border border-[#1c2840] bg-[#0b1120] shadow-[0_10px_30px_rgba(0,0,0,0.35)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#19243a] bg-[#0d1424] px-4 py-2.5">
            <div className="flex items-center gap-2.5">
              <span className="text-[#93c5fd]">
                <BookmarkIcon />
              </span>
              <h2 className="text-[11.5px] font-bold uppercase tracking-wider text-slate-200">
                Saved Examples
              </h2>
              <span className="rounded-full border border-[#263654] bg-[#080d18] px-2 py-0.5 font-mono text-[10.5px] text-slate-400">
                {savedExamples.length} saved
              </span>
            </div>

            {savedExamples.length > 0 && (
              <button
                type="button"
                onClick={handleClearAllSaved}
                className="cursor-pointer rounded-lg border border-[#2a3852] bg-[#131c2e] px-2.5 py-1 text-[11px] font-medium text-slate-400 transition-colors hover:border-rose-500/45 hover:text-rose-300"
              >
                Clear All
              </button>
            )}
          </div>

          <div className="p-4">
            {savedExamples.length === 0 ? (
              <p className="py-2 text-center text-[12.5px] italic text-[#52627e]">
                No saved examples yet — run any script and click{" "}
                <strong className="font-semibold not-italic text-slate-300">
                  Save
                </strong>{" "}
                in the editor header to store it in your browser.
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                {savedExamples.map((example) => (
                  <article
                    key={example.id}
                    className="flex flex-col justify-between gap-3 rounded-xl border border-[#1d2b44] bg-[#080d18] p-3.5 transition-colors hover:border-[#314a75]"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-[13px] font-bold text-white">
                            {example.title}
                          </h3>
                          <p className="font-mono text-[10.5px] text-slate-500">
                            {example.stepCount} steps &middot;{" "}
                            {formatSavedTime(example.savedAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteSaved(example.id)}
                          aria-label={`Delete ${example.title}`}
                          title="Delete example"
                          className="shrink-0 cursor-pointer rounded-md border border-transparent px-1.5 py-0.5 text-xs text-slate-500 transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          &times;
                        </button>
                      </div>

                      <pre className="max-h-[68px] overflow-hidden rounded-lg border border-[#172236] bg-[#050911] px-2.5 py-2 font-mono text-[11px] leading-[1.45] text-slate-300">
                        <code>{example.code}</code>
                      </pre>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                          Out:
                        </span>
                        {example.output.length === 0 ? (
                          <span className="font-mono text-[11px] italic text-slate-500">
                            (no logs)
                          </span>
                        ) : (
                          example.output.map((val, idx) => (
                            <span
                              key={`${example.id}-out-${idx}`}
                              className="rounded border border-[#34d399]/35 bg-[#0b2e24] px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-[#6ee7b7]"
                            >
                              {val}
                            </span>
                          ))
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 border-t border-[#162033] pt-2.5">
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(example, "simulator")}
                        className="flex-1 cursor-pointer rounded-lg bg-[#2563eb] px-3 py-1.5 text-[11.5px] font-bold text-white transition-colors hover:bg-[#3b82f6]"
                      >
                        Load &amp; Run
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadSaved(example, "game")}
                        className="flex-1 cursor-pointer rounded-lg border border-[#6d28d9]/60 bg-[#23143d] px-3 py-1.5 text-[11.5px] font-semibold text-purple-200 transition-colors hover:bg-[#311c56]"
                      >
                        Predict Quiz
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
