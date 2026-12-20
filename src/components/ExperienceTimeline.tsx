import { portfolio } from "@/data/portfolio";

export function ExperienceTimeline() {
  return (
    <section
      id="experience"
      aria-labelledby="experience-heading"
      className="border-b border-[var(--border)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
            01 / Experience
          </span>
          <h2
            id="experience-heading"
            className="text-2xl font-semibold tracking-tight text-[var(--fg)] sm:text-3xl"
          >
            Selected Impact
          </h2>
        </div>

        <ol className="mt-10 space-y-10">
          {portfolio.experience.map((item) => (
            <li
              key={`${item.company}-${item.period}`}
              className="grid grid-cols-1 gap-3 border-l border-[var(--border)] pl-5 sm:grid-cols-[170px_1fr] sm:gap-8 sm:border-l-0 sm:pl-0"
            >
              <div className="flex flex-col gap-0.5 sm:pt-0.5">
                <span className="font-mono text-xs font-medium text-[var(--fg-muted)]">
                  {item.period}
                </span>
                <span className="text-xs text-[var(--fg-subtle)]">
                  {item.location}
                </span>
              </div>

              <div className="sm:border-l sm:border-[var(--border)] sm:pl-8">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <h3 className="text-base font-semibold tracking-tight text-[var(--fg)]">
                    {item.role}
                  </h3>
                  <span className="text-sm text-[var(--fg-subtle)]">·</span>
                  <span className="text-sm font-medium text-[var(--accent)]">
                    {item.company}
                  </span>
                </div>

                {item.summary && (
                  <p className="mt-2 text-sm leading-relaxed text-[var(--fg-muted)]">
                    {item.summary}
                  </p>
                )}

                <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[var(--fg-muted)]">
                  {item.highlights.map((bullet) => (
                    <li key={bullet} className="flex gap-2.5">
                      <span
                        className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--border-strong)]"
                        aria-hidden="true"
                      />
                      <span>{bullet}</span>
                    </li>
                  ))}
                </ul>

                <ul className="mt-4 flex flex-wrap gap-1.5" aria-label={`${item.company} technologies`}>
                  {item.tags.map((tag) => (
                    <li
                      key={tag}
                      className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
                    >
                      {tag}
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          ))}
        </ol>

        <div className="mt-12 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-3.5 sm:flex sm:items-center sm:justify-between">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--fg-subtle)]">
              Education
            </p>
            <p className="mt-0.5 text-sm font-medium text-[var(--fg)]">
              {portfolio.education.degree} · {portfolio.education.institution}
            </p>
          </div>
          <p className="mt-1 font-mono text-xs text-[var(--fg-muted)] sm:mt-0">
            {portfolio.education.period} · {portfolio.education.location}
          </p>
        </div>
      </div>
    </section>
  );
}
