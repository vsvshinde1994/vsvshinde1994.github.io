"use client";

import { usePortfolio } from "@/components/PortfolioPreviewProvider";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV_ITEMS = [
  { label: "Home", href: "#top" },
  { label: "Experience", href: "#experience" },
  { label: "Projects", href: "#projects" },
  { label: "Skills", href: "#skills" },
  { label: "Contact", href: "#contact" },
];

export function Header() {
  const { portfolio, openDrawer, isDraftActive } = usePortfolio();

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg-nav)] backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <a
          href="#top"
          className="group flex items-center gap-3 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#7c3aed] via-[#6366f1] to-[#22d3ee] text-sm font-extrabold tracking-tight text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition-transform group-hover:scale-105"
          >
            VS
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-sm font-bold tracking-tight text-[var(--fg)]">
              {portfolio.profile.name}
            </span>
            <span className="text-[11px] font-medium text-[var(--fg-subtle)]">
              Sr. Staff Frontend Engineer
            </span>
          </span>
        </a>

        <nav aria-label="Primary navigation" className="flex items-center gap-2 sm:gap-3">
          <ul className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item, idx) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className={`relative rounded-lg px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)] ${
                    idx === 0
                      ? "text-[var(--violet)]"
                      : "text-[var(--fg-muted)] hover:bg-[var(--violet-soft)] hover:text-[var(--fg)]"
                  }`}
                >
                  {item.label}
                  {idx === 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -bottom-[1px] h-[2px] rounded-full bg-gradient-to-r from-[var(--violet)] to-[var(--cyan)]"
                    />
                  )}
                </a>
              </li>
            ))}
          </ul>

          <span className="hidden h-4 w-px bg-[var(--border)] md:inline-block" aria-hidden="true" />

          <button
            type="button"
            onClick={openDrawer}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--violet-soft)] px-3 font-mono text-[11px] font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--violet)]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isDraftActive ? "bg-[var(--amber)]" : "bg-[var(--cyan)]"
              }`}
              aria-hidden="true"
            />
            Agent
          </button>

          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
