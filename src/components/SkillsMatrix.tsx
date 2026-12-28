"use client";

import { usePortfolio } from "@/components/PortfolioPreviewProvider";

export function SkillsMatrix() {
  const { portfolio } = usePortfolio();

  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="border-b border-[var(--border)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--cyan)]">
            03 / Skills
          </span>
          <h2
            id="skills-heading"
            className="text-3xl font-extrabold tracking-tight text-[var(--fg)] sm:text-4xl"
          >
            Technical <span className="text-gradient">Architecture & Stack</span>
          </h2>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2">
          {portfolio.skills.map((group) => (
            <div
              key={group.category}
              className="glass-panel glass-panel-hover rounded-2xl p-6"
            >
              <h3 className="text-base font-bold tracking-tight text-[var(--fg)]">
                {group.category}
              </h3>
              <p className="mt-1 text-xs text-[var(--fg-subtle)]">
                {group.description}
              </p>

              <ul className="mt-4 flex flex-wrap gap-2">
                {group.skills.map((skill) => (
                  <li
                    key={skill}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/55 px-2.5 py-1 font-mono text-xs text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)]"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
