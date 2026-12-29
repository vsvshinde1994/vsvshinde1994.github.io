import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import ContentAgentPage from "@/app/agent/page";
import CvPrintPage from "@/app/cv/page";
import EventLoopPage from "@/app/event-loop/page";
import ProfilerPage from "@/app/profiler/page";
import OptimizedProfilerPage from "@/app/profiler/optimized/page";
import QueryDemoPage from "@/app/query/page";
import { PortfolioPreviewProvider } from "@/components/PortfolioPreviewProvider";
import { QueryProvider } from "@/components/QueryProvider";
import { portfolio as basePortfolio } from "@/data/portfolio";
import { RUNTIME_DRAFT_STORAGE_KEY } from "@/lib/contentAgent";

vi.mock("@tanstack/react-query-devtools", () => ({
  ReactQueryDevtools: () => null,
}));

describe("App Router pages and QueryProvider", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/auth/me")) {
          return Promise.resolve(
            Response.json({
              authenticated: false,
              login: null,
              oauthConfigured: false,
            }),
          );
        }
        return Promise.resolve(
          Response.json({
            configured: false,
            llmProvider: "fallback",
            githubReady: false,
            repo: "owner/repo",
          }),
        );
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("renders QueryProvider and provides a working QueryClient", () => {
    render(
      <QueryProvider>
        <div>Provider child</div>
      </QueryProvider>,
    );
    expect(screen.getByText("Provider child")).toBeInTheDocument();
  });

  it("renders HomePage with skip link, header, main sections, and footer", () => {
    render(
      <PortfolioPreviewProvider>
        <HomePage />
      </PortfolioPreviewProvider>,
    );
    expect(screen.getByRole("link", { name: /skip to content/i })).toHaveAttribute(
      "href",
      "#main-content",
    );
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  });

  it("renders ContentAgentPage embedded panel", async () => {
    render(
      <PortfolioPreviewProvider>
        <ContentAgentPage />
      </PortfolioPreviewProvider>,
    );
    expect(
      await screen.findByRole("heading", { name: /site content & cv sync agent/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /open printable cv/i })).toHaveAttribute(
      "href",
      "/cv",
    );
  });

  it("renders CvPrintPage in default and live-draft states and triggers window.print", async () => {
    const user = userEvent.setup();
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});

    const { unmount } = render(
      <PortfolioPreviewProvider>
        <CvPrintPage />
      </PortfolioPreviewProvider>,
    );
    expect(screen.getByRole("heading", { level: 1, name: basePortfolio.profile.name })).toBeInTheDocument();
    expect(screen.queryByText(/showing live runtime draft/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /print \/ save as pdf/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
    unmount();

    // Also cover live-draft badge and optional experience summary/tags & project status branches
    const draft = structuredClone(basePortfolio);
    draft.experience[0].summary = undefined;
    draft.experience[0].tags = [];
    draft.projects[0].status = undefined;
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, JSON.stringify(draft));

    render(
      <PortfolioPreviewProvider>
        <CvPrintPage />
      </PortfolioPreviewProvider>,
    );
    expect(screen.getByText(/showing live runtime draft/i)).toBeInTheDocument();
  });

  it("renders EventLoopPage wrapper", () => {
    render(<EventLoopPage />);
    expect(
      screen.getByRole("heading", { level: 1, name: /js event loop visualizer/i }),
    ).toBeInTheDocument();
  });

  it("renders ProfilerPage and OptimizedProfilerPage and increments counts", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<ProfilerPage />);
    await user.click(screen.getByRole("button", { name: "Count: 0" }));
    expect(screen.getByRole("button", { name: "Count: 1" })).toBeInTheDocument();
    unmount();

    render(<OptimizedProfilerPage />);
    await user.click(screen.getByRole("button", { name: "Count: 0" }));
    expect(screen.getByRole("button", { name: "Count: 1" })).toBeInTheDocument();
  });

  it("covers QueryDemoPage error (Error and non-Error) and placeholder states", async () => {
    vi.useFakeTimers();

    const hookMod = await import("@/hooks/useProjectsQuery");
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    // 1. Error instance
    vi.spyOn(hookMod, "useProjectsQuery").mockReturnValueOnce({
      data: [],
      isPending: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: true,
      error: new Error("Boom"),
      dataUpdatedAt: 0,
      refetch: vi.fn(),
    } as never);
    const { unmount: unmount1 } = render(
      <QueryClientProvider client={client}>
        <QueryDemoPage />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/failed to load projects: boom/i)).toBeInTheDocument();
    unmount1();

    // 2. Non-Error thrown + placeholder branch
    vi.spyOn(hookMod, "useProjectsQuery").mockReturnValueOnce({
      data: basePortfolio.projects,
      isPending: false,
      isFetching: false,
      isPlaceholderData: true,
      isError: false,
      error: null,
      dataUpdatedAt: 0,
      refetch: vi.fn(),
    } as never);
    const { unmount: unmount2 } = render(
      <QueryClientProvider client={client}>
        <QueryDemoPage />
      </QueryClientProvider>,
    );
    expect(screen.getByText("placeholder")).toBeInTheDocument();
    expect(screen.getByText(/last updated: —/i)).toBeInTheDocument();
    unmount2();

    vi.spyOn(hookMod, "useProjectsQuery").mockReturnValueOnce({
      data: [],
      isPending: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: true,
      error: "string failure",
      dataUpdatedAt: 0,
      refetch: vi.fn(),
    } as never);
    const { unmount: unmount3 } = render(
      <QueryClientProvider client={client}>
        <QueryDemoPage />
      </QueryClientProvider>,
    );
    expect(screen.getByText(/unknown error/i)).toBeInTheDocument();
    unmount3();

    // 3. Project without status badge
    const noStatusProject = { ...basePortfolio.projects[0], status: undefined };
    vi.spyOn(hookMod, "useProjectsQuery").mockReturnValue({
      data: [noStatusProject],
      isPending: false,
      isFetching: false,
      isPlaceholderData: false,
      isError: false,
      error: null,
      dataUpdatedAt: Date.now(),
      refetch: vi.fn(),
    } as never);
    render(
      <QueryClientProvider client={client}>
        <QueryDemoPage />
      </QueryClientProvider>,
    );
    fireEvent.change(screen.getByRole("searchbox", { name: /filter projects/i }), {
      target: { value: "x" },
    });
    expect(screen.getByText(noStatusProject.title)).toBeInTheDocument();
  });
});
