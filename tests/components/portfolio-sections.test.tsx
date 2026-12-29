import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContactFooter } from "@/components/ContactFooter";
import { ExperienceTimeline } from "@/components/ExperienceTimeline";
import { FeaturedProjects } from "@/components/FeaturedProjects";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { PortfolioPreviewProvider } from "@/components/PortfolioPreviewProvider";
import { SkillsMatrix } from "@/components/SkillsMatrix";
import { ThemeToggle } from "@/components/ThemeToggle";
import { portfolio as basePortfolio } from "@/data/portfolio";
import { RUNTIME_DRAFT_STORAGE_KEY } from "@/lib/contentAgent";

describe("ThemeToggle", () => {
  beforeEach(() => {
    document.documentElement.classList.add("dark");
    window.localStorage.clear();
  });

  it("toggles the root dark class and persists the selection in localStorage", async () => {
    const user = userEvent.setup();
    render(<ThemeToggle />);

    const button = screen.getByRole("button", { name: /toggle color theme/i });
    await user.click(button);

    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem("theme")).toBe("light");

    await user.click(button);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(window.localStorage.getItem("theme")).toBe("dark");
  });

  it("does not throw if localStorage throws", async () => {
    const user = userEvent.setup();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });

    render(<ThemeToggle />);
    await user.click(screen.getByRole("button", { name: /toggle color theme/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(false);
  });
});

describe("Portfolio section components", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders Header with navigation landmarks and Agent trigger", () => {
    render(
      <PortfolioPreviewProvider>
        <Header />
      </PortfolioPreviewProvider>,
    );

    const nav = screen.getByRole("navigation", { name: /primary navigation/i });
    for (const label of ["Home", "Experience", "Projects", "Skills", "Contact"]) {
      expect(within(nav).getByRole("link", { name: label })).toBeInTheDocument();
    }
    expect(within(nav).getByRole("button", { name: /agent/i })).toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: /toggle color theme/i })).toBeInTheDocument();
  });

  it("shows amber indicator dot in Header when a live draft is active", () => {
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, JSON.stringify(basePortfolio));
    render(
      <PortfolioPreviewProvider>
        <Header />
      </PortfolioPreviewProvider>,
    );
    const agentBtn = screen.getByRole("button", { name: /^agent$/i });
    expect(agentBtn.querySelector("span")?.className).toContain("bg-[var(--amber)]");
  });

  it("renders Hero heading, CTAs, resume download, and social links", () => {
    render(
      <PortfolioPreviewProvider>
        <Hero />
      </PortfolioPreviewProvider>,
    );

    expect(
      screen.getByRole("heading", { level: 1, name: /building digital experiences/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /view projects/i })).toHaveAttribute(
      "href",
      "#projects",
    );
    const resumeLink = screen.getByRole("link", { name: /download resume/i });
    expect(resumeLink).toHaveAttribute("href", basePortfolio.profile.resumeUrl);
    expect(resumeLink).toHaveAttribute("download");
    expect(screen.getByRole("link", { name: /linkedin/i })).toHaveAttribute(
      "href",
      basePortfolio.profile.linkedinUrl,
    );
    expect(screen.getByRole("link", { name: /github/i })).toHaveAttribute(
      "href",
      basePortfolio.profile.githubUrl,
    );
  });

  it("renders ExperienceTimeline entries and Education block", () => {
    render(
      <PortfolioPreviewProvider>
        <ExperienceTimeline />
      </PortfolioPreviewProvider>,
    );

    for (const item of basePortfolio.experience) {
      expect(screen.getByText(item.company)).toBeInTheDocument();
    }
    expect(
      screen.getByText((content) => content.includes(basePortfolio.education.institution)),
    ).toBeInTheDocument();
  });

  it("renders FeaturedProjects cards with Problem, Architecture, Outcome, and live demo link", () => {
    const draft = structuredClone(basePortfolio);
    draft.projects[0].liveUrl = "https://example.com/demo";
    window.localStorage.setItem(RUNTIME_DRAFT_STORAGE_KEY, JSON.stringify(draft));

    render(
      <PortfolioPreviewProvider>
        <FeaturedProjects />
      </PortfolioPreviewProvider>,
    );

    const articles = screen.getAllByRole("article");
    expect(articles).toHaveLength(basePortfolio.projects.length);
    for (const project of basePortfolio.projects) {
      expect(screen.getByRole("heading", { level: 3, name: project.title })).toBeInTheDocument();
    }
    expect(
      screen.getByRole("link", { name: /enrichment-lookup-coordinator source code on github/i }),
    ).toHaveAttribute(
      "href",
      "https://github.com/vsvshinde1994/Enrichment-Lookup-Coordinator",
    );
    expect(
      screen.getByRole("link", { name: /gemini-rag-eval live demo/i }),
    ).toHaveAttribute("href", "https://example.com/demo");
  });

  it("renders SkillsMatrix categories and skill badges", () => {
    render(
      <PortfolioPreviewProvider>
        <SkillsMatrix />
      </PortfolioPreviewProvider>,
    );

    for (const group of basePortfolio.skills) {
      expect(screen.getByRole("heading", { level: 3, name: group.category })).toBeInTheDocument();
      for (const skill of group.skills) {
        expect(screen.getByText(skill)).toBeInTheDocument();
      }
    }
  });

  it("copies email via Clipboard API and resets label after 2 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();

    render(
      <PortfolioPreviewProvider>
        <ContactFooter />
      </PortfolioPreviewProvider>,
    );

    await user.click(
      screen.getByRole("button", { name: new RegExp(`copy ${basePortfolio.profile.email}`, "i") }),
    );

    expect(writeText).toHaveBeenCalledWith(basePortfolio.profile.email);
    expect(screen.getByRole("button", { name: /email copied to clipboard/i })).toHaveTextContent(
      "Copied!",
    );

    act(() => {
      vi.advanceTimersByTime(2050);
    });

    expect(screen.getByRole("button", { name: /copy/i })).toHaveTextContent("Copy Email");
  });

  it("falls back to document.execCommand when Clipboard API rejects and resets after 2 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", {
      value: execCommand,
      configurable: true,
    });
    const clipboardSpy = vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(
      new Error("Clipboard denied"),
    );

    render(
      <PortfolioPreviewProvider>
        <ContactFooter />
      </PortfolioPreviewProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: new RegExp(`copy ${basePortfolio.profile.email}`, "i") }),
    );

    expect(clipboardSpy).toHaveBeenCalled();
    expect(
      await screen.findByRole("button", { name: /email copied to clipboard/i }),
    ).toBeInTheDocument();
    expect(execCommand).toHaveBeenCalledWith("copy");

    act(() => {
      vi.advanceTimersByTime(2050);
    });
    expect(screen.getByRole("button", { name: /copy/i })).toHaveTextContent("Copy Email");

    Reflect.deleteProperty(document, "execCommand");
  });
});
