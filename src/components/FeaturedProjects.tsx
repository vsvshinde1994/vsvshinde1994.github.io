"use client";

import { usePortfolio } from "@/components/PortfolioPreviewProvider";
import { ArrowUpRightIcon, GitHubIcon } from "@/components/Icon";

export function FeaturedProjects() {
  const { portfolio } = usePortfolio();

  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="border-b border-[var(--border)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="flex flex-col gap-2">
          <span className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--cyan)]">
            02 / Projects
          </span>
          <h2
            id="projects-heading"
            className="text-3xl font-extrabold tracking-tight text-[var(--fg)] sm:text-4xl"
          >
            Featured <span className="text-gradient">Engineering Work</span>
          </h2>
          <p className="max-w-2xl text-sm text-[var(--fg-muted)] sm:text-[15px]">
            Structured Problem → Architecture → Outcome writeups spanning AI evaluation, rate-limited coordination, and enterprise UI platforms.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-2">
          {portfolio.projects.map((project, index) => (
            <article
              key={project.id}
              className="glass-panel glass-panel-hover group flex flex-col justify-between rounded-2xl p-6"
            >
              <div>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[var(--violet)]">
                        0{index + 1}
                      </span>
                      {project.status && (
                        <span className="rounded-full border border-[var(--border)] bg-[var(--cyan-soft)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--cyan)]">
                          {project.status}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-lg font-bold tracking-tight text-[var(--fg)]">
                      {project.title}
                    </h3>
                    <p className="text-xs font-medium text-[var(--fg-muted)]">
                      {project.subtitle}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {project.githubUrl && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${project.title} source code on GitHub`}
                        title="View on GitHub"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
                      >
                        <GitHubIcon className="h-4 w-4" />
                      </a>
                    )}
                    {project.liveUrl && (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${project.title} live demo`}
                        title="Open live demo"
                        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cyan)]"
                      >
                        <ArrowUpRightIcon className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </div>

                <dl className="mt-5 space-y-3.5 text-[13px] leading-relaxed">
                  <div>
                    <dt className="inline-block rounded-md bg-[var(--amber-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--amber)]">
                      Problem
                    </dt>
                    <dd className="mt-1.5 text-[var(--fg-muted)]">
                      {project.problem}
                    </dd>
                  </div>

                  <div>
                    <dt className="inline-block rounded-md bg-[var(--violet-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--violet)]">
                      Architecture
                    </dt>
                    <dd className="mt-1.5 text-[var(--fg-muted)]">
                      {project.architecture}
                    </dd>
                  </div>

                  <div>
                    <dt className="inline-block rounded-md bg-[var(--emerald-soft)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--emerald)]">
                      Outcome
                    </dt>
                    <dd className="mt-1.5 text-[var(--fg-muted)]">
                      {project.outcome}
                    </dd>
                  </div>
                </dl>
              </div>

              <ul
                className="mt-6 flex flex-wrap gap-2 border-t border-[var(--border)] pt-4"
                aria-label={`${project.title} tech stack`}
              >
                {project.tags.map((tag) => (
                  <li
                    key={tag}
                    className="rounded-lg border border-[var(--border)] bg-[var(--bg)]/50 px-2.5 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
                  >
                    {tag}
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
