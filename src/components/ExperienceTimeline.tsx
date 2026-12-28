"use client";

import { usePortfolio } from "@/components/PortfolioPreviewProvider";

export function ExperienceTimeline() {
  const { portfolio } = usePortfolio();

  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="border-b border-[var(--border)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--cyan)]">
            01 / Experience
          </span>
          <h2
            id="experience-heading"
            className="text-3xl font-extrabold tracking-tight text-[var(--fg)] sm:text-4xl"
          >
            Selected <span className="text-gradient">Impact</span>
          </h2>
          <p className="max-w-2xl text-sm text-[var(--fg-muted)] sm:text-[15px]">
            Architecture-led engineering across enterprise cloud security, design systems, and scalable frontend platforms.
          </p>
        </div>

        <ol className="mt-12 space-y-6">
          {portfolio.experience.map((item) => (
            <li
              key={`${item.company}-${item.period}`}
              className="glass-panel glass-panel-hover grid grid-cols-1 gap-4 rounded-2xl p-6 sm:grid-cols-[180px_1fr] sm:gap-8"
            >
              <div className="flex flex-col gap-1 sm:pt-0.5">
                <span className="font-mono text-xs font-semibold text-[var(--cyan)]">
                  {item.period}
                </span>
                <span className="text-xs text-[var(--fg-subtle)]">
                  {item.location}
                </span>
              </div>

              <div>
                <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                  <h3 className="text-lg font-bold tracking-tight text-[var(--fg)]">
                    {item.role}
                  </h3>
                  <span className="text-sm text-[var(--fg-subtle)]">·</span>
                  <span className="text-sm font-semibold text-[var(--violet)]">
                    {item.company}
                  </span>
                </div>

                {item.summary && (
                  <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
                    {item.summary}
                  </p>
                )}

                <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-[var(--fg-muted)]">
                  {item.highlights.map((bullet) => (
                    <li key={bullet} className="flex gap-3">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gradient-to-r from-[var(--violet)] to-[var(--cyan)]"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <ul
                  className="mt-5 flex flex-wrap gap-2"
                  aria-label={`${item.company} technologies`}
                >
                  {item.tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded-lg border border-[var(--border)] bg-[var(--violet-soft)]/50 px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--fg)]"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>

        <div className="glass-panel mt-8 flex flex-col gap-1 rounded-2xl px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--cyan)]">
              Education
            </p>
            <p className="mt-0.5 text-sm font-semibold text-[var(--fg)]">
              {portfolio.education.degree} · {portfolio.education.institution}
            </p>
          </div>
          <p className="font-mono text-xs text-[var(--fg-muted)]">
            {portfolio.education.period} · {portfolio.education.location}
          </p>
        </div>
      </div>
    </section>
  );
}
