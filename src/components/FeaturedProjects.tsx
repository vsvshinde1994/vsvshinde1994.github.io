import { portfolio } from "@/data/portfolio";
import { ArrowUpRightIcon, GitHubIcon } from "@/components/Icon";

export function FeaturedProjects() {
  return (
    <section
      id="projects"
      aria-labelledby="projects-heading"
      className="border-b border-[var(--border)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
            02 / Projects
          </span>
          <h2
            id="projects-heading"
            className="text-2xl font-semibold tracking-tight text-[var(--fg)] sm:text-3xl"
          >
            Featured Engineering Writeups
          </h2>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            Concise Problem → Architecture → Outcome breakdowns across AI workflows, distributed coordination, and enterprise UI systems.
          </p>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2">
          {portfolio.projects.map((project) => (
            <article
              key={project.id}
              className="flex flex-col justify-between rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-5 transition-colors hover:border-[var(--border-strong)]"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    {project.status && (
                      <span className="font-mono text-[11px] text-[var(--fg-subtle)]">
                        {project.status}
                      </span>
                    )}
                    <h3 className="mt-0.5 text-base font-semibold tracking-tight text-[var(--fg)]">
                      {project.title}
                    </h3>
                    <p className="text-xs text-[var(--fg-muted)]">
                      {project.subtitle}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    {project.githubUrl && (
                      <a
                        href={project.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${project.title} source code on GitHub`}
                        title="View on GitHub"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <GitHubIcon className="h-3.5 w-3.5" />
                      </a>
                    )}
                    {project.liveUrl && (
                      <a
                        href={project.liveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`${project.title} live demo`}
                        title="Open live demo"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                      >
                        <ArrowUpRightIcon className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <dl className="mt-4 space-y-3 text-xs leading-relaxed">
                  <div>
                    <dt className="inline-block rounded bg-[var(--amber-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--amber)]">
                      Problem
                    </dt>
                    <dd className="mt-1 text-[var(--fg-muted)]">
                      {project.problem}
                    </dd>
                  </div>

                  <div>
                    <dt className="inline-block rounded bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--accent)]">
                      Architecture
                    </dt>
                    <dd className="mt-1 text-[var(--fg-muted)]">
                      {project.architecture}
                    </dd>
                  </div>

                  <div>
                    <dt className="inline-block rounded bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--emerald)]">
                      Outcome
                    </dt>
                    <dd className="mt-1 text-[var(--fg-muted)]">
                      {project.outcome}
                    </dd>
                  </div>
                </dl>
              </div>

              <ul
                className="mt-5 flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-4"
                aria-label={`${project.title} tech stack`}
              >
                {project.tags.map((tag) => (
                  <li
                    key={tag}
                    className="rounded border border-[var(--border)] bg-[var(--bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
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
