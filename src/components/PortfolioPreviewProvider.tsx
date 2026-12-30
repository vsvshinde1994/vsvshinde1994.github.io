"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import Link from "next/link";
import { portfolio as basePortfolio, type PortfolioData } from "@/data/portfolio";
import { RUNTIME_DRAFT_STORAGE_KEY } from "@/lib/contentAgent";
import { ContentAgentDrawer } from "@/components/ContentAgentDrawer";

interface PortfolioContextValue {
  portfolio: PortfolioData;
  isDraftActive: boolean;
  isDrawerOpen: boolean;
  applyDraft: (next: PortfolioData) => void;
  discardDraft: () => void;
  openDrawer: () => void;
  closeDrawer: () => void;
}

const PortfolioContext = createContext<PortfolioContextValue>({
  portfolio: basePortfolio,
  isDraftActive: false,
  isDrawerOpen: false,
  applyDraft: () => {},
  discardDraft: () => {},
  openDrawer: () => {},
  closeDrawer: () => {},
});

const listeners = new Set<() => void>();
let cachedRaw: string | null = null;
let cachedParsed: PortfolioData | null = null;

function readDraftSnapshot(): PortfolioData | null {
  /* v8 ignore next -- client-only snapshot; SSR uses getServerSnapshot */
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RUNTIME_DRAFT_STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    if (!raw) {
      cachedParsed = null;
      return null;
    }
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "profile" in parsed) {
      cachedParsed = parsed as PortfolioData;
      return cachedParsed;
    }
    cachedParsed = null;
    return null;
  } catch {
    return null;
  }
}

function writeDraft(next: PortfolioData | null) {
  /* v8 ignore next -- client-only mutator */
  if (typeof window === "undefined") return;
  try {
    if (next === null) {
      window.localStorage.removeItem(RUNTIME_DRAFT_STORAGE_KEY);
      cachedRaw = null;
      cachedParsed = null;
    } else {
      const raw = JSON.stringify(next);
      window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, raw);
      cachedRaw = raw;
      cachedParsed = next;
    }
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
  listeners.forEach((listener) => listener());
}

function subscribeDraft(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  const handleStorage = (e: StorageEvent) => {
    if (e.key === RUNTIME_DRAFT_STORAGE_KEY) {
      cachedRaw = null;
      onStoreChange();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

const DRAFT_API_KEY_NAME = "default";

function getDraftApiUrl(): string {
  return (process.env.NEXT_PUBLIC_DRAFT_API_URL ?? "").replace(/\/+$/, "");
}

function getDraftApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const apiKey = process.env.NEXT_PUBLIC_DRAFT_API_KEY?.trim();
  if (apiKey) {
    headers["x-api-key"] = apiKey;
  }
  return headers;
}

export function PortfolioPreviewProvider({ children }: { children: ReactNode }) {
  const draft = useSyncExternalStore(
    subscribeDraft,
    readDraftSnapshot,
    () => null,
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    const baseUrl = getDraftApiUrl();
    if (!baseUrl) return;
    let cancelled = false;
    fetch(`${baseUrl}/api/drafts/${DRAFT_API_KEY_NAME}`, {
      headers: getDraftApiHeaders(),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (cancelled || !data || typeof data !== "object") return;
        const portfolio = (data as { portfolio?: unknown }).portfolio;
        if (portfolio && typeof portfolio === "object" && "profile" in portfolio) {
          writeDraft(portfolio as PortfolioData);
        }
      })
      .catch(() => {
        // Express draft server unavailable; keep localStorage draft
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const applyDraft = useCallback((next: PortfolioData) => {
    writeDraft(next);
    const baseUrl = getDraftApiUrl();
    if (!baseUrl) return;
    fetch(`${baseUrl}/api/drafts/${DRAFT_API_KEY_NAME}`, {
      method: "PUT",
      headers: getDraftApiHeaders(),
      body: JSON.stringify({ portfolio: next }),
    }).catch(() => {
      // Keep localStorage draft when Express server is unreachable
    });
  }, []);

  const discardDraft = useCallback(() => {
    writeDraft(null);
    const baseUrl = getDraftApiUrl();
    if (!baseUrl) return;
    fetch(`${baseUrl}/api/drafts/${DRAFT_API_KEY_NAME}`, {
      method: "DELETE",
      headers: getDraftApiHeaders(),
    }).catch(() => {
      // Keep localStorage cleared when Express server is unreachable
    });
  }, []);

  const openDrawer = useCallback(() => setIsDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

  const activePortfolio = draft ?? basePortfolio;
  const isDraftActive = draft !== null;

  return (
    <PortfolioContext.Provider
      value={{
        portfolio: activePortfolio,
        isDraftActive,
        isDrawerOpen,
        applyDraft,
        discardDraft,
        openDrawer,
        closeDrawer,
      }}
    >
      {children}

      {isDraftActive && !isDrawerOpen && (
        <div
          role="status"
          className="print:hidden fixed bottom-4 left-1/2 z-40 flex max-w-[95vw] -translate-x-1/2 flex-wrap items-center gap-2.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs shadow-2xl backdrop-blur-xl"
        >
          <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-[var(--amber)]">
            <span className="h-2 w-2 rounded-full bg-[var(--amber)]" />
            Live Draft Active
          </span>
          <button
            type="button"
            onClick={openDrawer}
            className="cursor-pointer rounded-lg bg-[var(--cta-bg)] px-2.5 py-1 font-semibold text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)]"
          >
            Open Agent
          </button>
          <Link
            href="/cv"
            className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/60 px-2.5 py-1 font-medium text-[var(--fg)] hover:border-[var(--border-strong)]"
          >
            Preview CV
          </Link>
          <button
            type="button"
            onClick={discardDraft}
            className="cursor-pointer rounded-lg border border-rose-500/40 px-2.5 py-1 font-medium text-rose-300 hover:bg-rose-500/10"
          >
            Discard
          </button>
        </div>
      )}

      {isDrawerOpen && <ContentAgentDrawer onClose={closeDrawer} />}
    </PortfolioContext.Provider>
  );
}

export function usePortfolio() {
  return useContext(PortfolioContext);
}
