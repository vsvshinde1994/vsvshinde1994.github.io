import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import QueryDemoPage from "@/app/query/page";
import { portfolio } from "@/data/portfolio";

function renderQueryPage() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
    },
  });
  return render(
    <QueryClientProvider client={client}>
      <QueryDemoPage />
    </QueryClientProvider>,
  );
}

describe("QueryDemoPage (/query)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows pending state, renders projects, filters by search, handles empty state, and refetches", async () => {
    vi.useFakeTimers();
    renderQueryPage();

    expect(screen.getByText("pending")).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });

    expect(screen.getByText("fresh")).toBeInTheDocument();
    expect(screen.getByText(`Results: ${portfolio.projects.length}`)).toBeInTheDocument();

    const searchInput = screen.getByRole("searchbox", { name: /filter projects/i });
    fireEvent.change(searchInput, { target: { value: "gemini-rag" } });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });

    expect(screen.getByText("Results: 1")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "gemini-rag-eval" })).toBeInTheDocument();

    // Empty search state
    fireEvent.change(searchInput, { target: { value: "nonexistent-xyz" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(screen.getByText(/no projects match/i)).toBeInTheDocument();

    // Manual refetch button transitions through Refreshing...
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /refetch/i }));
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByRole("button", { name: /refreshing/i })).toBeDisabled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(screen.getByRole("button", { name: /refetch/i })).toBeEnabled();
  });
});
