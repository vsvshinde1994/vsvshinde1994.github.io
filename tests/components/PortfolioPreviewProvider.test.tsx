import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  PortfolioPreviewProvider,
  usePortfolio,
} from "@/components/PortfolioPreviewProvider";
import { portfolio as basePortfolio } from "@/data/portfolio";
import { RUNTIME_DRAFT_STORAGE_KEY } from "@/lib/contentAgent";

function DraftConsumer() {
  const { portfolio, isDraftActive, applyDraft, discardDraft, openDrawer, closeDrawer } =
    usePortfolio();
  return (
    <div>
      <p data-testid="headline">{portfolio.profile.headline}</p>
      <p data-testid="draft-flag">{String(isDraftActive)}</p>
      <button
        type="button"
        onClick={() =>
          applyDraft({
            ...basePortfolio,
            profile: { ...basePortfolio.profile, headline: "Draft Headline" },
          })
        }
      >
        Apply Draft
      </button>
      <button type="button" onClick={discardDraft}>
        Clear Draft
      </button>
      <button type="button" onClick={openDrawer}>
        Show Drawer
      </button>
      <button type="button" onClick={closeDrawer}>
        Hide Drawer
      </button>
    </div>
  );
}

describe("PortfolioPreviewProvider", () => {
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
            configured: true,
            llmProvider: "fallback",
            githubReady: false,
            repo: "owner/repo",
          }),
        );
      }),
    );
  });

  it("applies, persists, displays status banner for, and discards runtime drafts", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioPreviewProvider>
        <DraftConsumer />
      </PortfolioPreviewProvider>,
    );

    expect(screen.getByTestId("headline")).toHaveTextContent(
      basePortfolio.profile.headline,
    );
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("false");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Apply Draft" }));

    expect(screen.getByTestId("headline")).toHaveTextContent("Draft Headline");
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("true");
    expect(screen.getByRole("status")).toHaveTextContent("Live Draft Active");
    expect(window.localStorage.getItem(RUNTIME_DRAFT_STORAGE_KEY)).toContain(
      "Draft Headline",
    );

    // Clicking Discard on the floating status banner clears localStorage and restores base data
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByTestId("headline")).toHaveTextContent(
      basePortfolio.profile.headline,
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(window.localStorage.getItem(RUNTIME_DRAFT_STORAGE_KEY)).toBeNull();
  });

  it("opens ContentAgentDrawer when triggered and closes cleanly", async () => {
    const user = userEvent.setup();
    render(
      <PortfolioPreviewProvider>
        <DraftConsumer />
      </PortfolioPreviewProvider>,
    );

    await user.click(screen.getByRole("button", { name: "Show Drawer" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalled();
    });

    await user.click(screen.getByRole("button", { name: /close/i }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ignores corrupted localStorage draft JSON safely", () => {
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, "{not valid json");
    render(
      <PortfolioPreviewProvider>
        <DraftConsumer />
      </PortfolioPreviewProvider>,
    );

    expect(screen.getByTestId("headline")).toHaveTextContent(
      basePortfolio.profile.headline,
    );
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("false");
  });

  it("ignores valid JSON lacking profile, handles storage events, and survives write errors", async () => {
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, JSON.stringify({ nope: true }));
    const { act } = await import("@testing-library/react");
    render(
      <PortfolioPreviewProvider>
        <DraftConsumer />
      </PortfolioPreviewProvider>,
    );
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("false");

    // Cross-tab storage event updates snapshot
    const externalDraft = {
      ...basePortfolio,
      profile: { ...basePortfolio.profile, headline: "Cross Tab Draft" },
    };
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, JSON.stringify(externalDraft));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "other-key" }));
      window.dispatchEvent(
        new StorageEvent("storage", { key: RUNTIME_DRAFT_STORAGE_KEY }),
      );
    });
    expect(screen.getByTestId("headline")).toHaveTextContent("Cross Tab Draft");

    // Quota / privacy-mode error during writeDraft is swallowed safely
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Apply Draft" }));
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("true");
  });

  it("renders default context no-op actions outside a provider", async () => {
    const user = userEvent.setup();
    render(<DraftConsumer />);
    await user.click(screen.getByRole("button", { name: "Apply Draft" }));
    await user.click(screen.getByRole("button", { name: "Clear Draft" }));
    await user.click(screen.getByRole("button", { name: "Show Drawer" }));
    await user.click(screen.getByRole("button", { name: "Hide Drawer" }));
    expect(screen.getByTestId("draft-flag")).toHaveTextContent("false");
  });
});
