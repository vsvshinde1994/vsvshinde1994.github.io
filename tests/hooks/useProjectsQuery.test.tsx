import { type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { portfolio } from "@/data/portfolio";
import { projectKeys, useProjectsQuery } from "@/hooks/useProjectsQuery";

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe("useProjectsQuery", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("normalizes query keys with trim and lowercase", () => {
    expect(projectKeys.all).toEqual(["projects"]);
    expect(projectKeys.list("  RAG  ")).toEqual(["projects", { search: "rag" }]);
  });

  it("loads all projects after the simulated fetch delay", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useProjectsQuery(""), {
      wrapper: createWrapper(),
    });

    expect(result.current.isPending).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });

    expect(result.current.isSuccess).toBe(true);
    expect(result.current.data).toHaveLength(portfolio.projects.length);
  });

  it("filters case-insensitively and retains previous data while fetching", async () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ search }) => useProjectsQuery(search),
      {
        initialProps: { search: "" },
        wrapper: createWrapper(),
      },
    );

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(result.current.data).toHaveLength(portfolio.projects.length);

    rerender({ search: "  gemini " });
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toHaveLength(portfolio.projects.length);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(result.current.isPlaceholderData).toBe(false);
    expect(result.current.data?.map((p) => p.id)).toEqual(["gemini-rag-eval"]);

    rerender({ search: "definitely-not-a-real-project" });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(result.current.data).toEqual([]);
  });
});
