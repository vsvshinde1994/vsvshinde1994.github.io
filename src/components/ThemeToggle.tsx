"use client";

import { MoonIcon, SunIcon } from "@/components/Icon";

export function ThemeToggle() {
  function toggleTheme() {
    const isDark = document.documentElement.classList.contains("dark");
    const next = isDark ? "light" : "dark";
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Ignore storage access errors in restricted browsing modes
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle color theme"
      title="Toggle dark / light mode"
      className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
    >
      <SunIcon className="hidden h-3.5 w-3.5 text-[var(--cyan)] dark:block" />
      <span className="hidden font-mono text-[11px] dark:inline">Light</span>
      <MoonIcon className="block h-3.5 w-3.5 text-[var(--violet)] dark:hidden" />
      <span className="inline font-mono text-[11px] dark:hidden">Dark</span>
    </button>
  );
}
