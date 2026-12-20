import { portfolio } from "@/data/portfolio";
import {
  DownloadIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
} from "@/components/Icon";

export function Hero() {
  const { profile, metrics } = portfolio;

  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="border-b border-[var(--border)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
          {profile.eyebrow}
        </p>

        <h1
          id="hero-heading"
          className="mt-4 max-w-3xl text-3xl font-semibold tracking-tight text-[var(--fg)] sm:text-5xl sm:leading-[1.1]"
        >
          {profile.headline}
        </h1>

        <p className="mt-3 text-lg font-medium tracking-tight text-[var(--fg-muted)] sm:text-xl">
          {profile.subheadline}
        </p>

        <p className="mt-5 max-w-2xl text-[15px] leading-relaxed text-[var(--fg-muted)] sm:text-base">
          {profile.valueProp}
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href={profile.resumeUrl}
            download
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--cta-bg)] px-4 text-sm font-medium text-[var(--cta-fg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
          >
            <DownloadIcon className="h-4 w-4" />
            Download Resume
          </a>

          <a
            href={profile.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <LinkedInIcon className="h-4 w-4 text-[var(--fg-muted)]" />
            LinkedIn
          </a>

          <a
            href={profile.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <GitHubIcon className="h-4 w-4 text-[var(--fg-muted)]" />
            GitHub
          </a>

          <a
            href={`mailto:${profile.email}`}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
          >
            <MailIcon className="h-4 w-4 text-[var(--fg-muted)]" />
            Email
          </a>
        </div>

        <dl className="mt-12 grid grid-cols-1 gap-4 border-t border-[var(--border)] pt-8 sm:grid-cols-3">
          {metrics.map((metric) => (
            <div key={metric.label} className="flex flex-col gap-1">
              <dt className="font-mono text-xs text-[var(--fg-subtle)]">
                {metric.label}
              </dt>
              <dd className="text-lg font-semibold tracking-tight text-[var(--fg)]">
                {metric.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
