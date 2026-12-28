"use client";

import { useState } from "react";
import { usePortfolio } from "@/components/PortfolioPreviewProvider";
import {
  CheckIcon,
  CopyIcon,
  DownloadIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
  PhoneIcon,
} from "@/components/Icon";

export function ContactFooter() {
  const { portfolio } = usePortfolio();
  const [copied, setCopied] = useState(false);
  const { profile } = portfolio;

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = profile.email;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "absolute";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <footer id="contact" aria-labelledby="contact-heading" className="relative py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-5 sm:px-8">
        <div className="glass-panel rounded-3xl p-8 sm:p-10">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <span className="font-mono text-xs font-medium uppercase tracking-widest text-[var(--cyan)]">
                04 / Contact
              </span>
              <h2
                id="contact-heading"
                className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--fg)] sm:text-4xl"
              >
                Let&apos;s build something{" "}
                <span className="text-gradient">exceptional.</span>
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--fg-muted)]">
                {profile.targetRoles}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopyEmail}
                aria-label={copied ? "Email copied to clipboard" : `Copy ${profile.email}`}
                className="cta-glow inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 text-sm font-semibold text-[var(--cta-fg)] transition-all hover:bg-[var(--cta-bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cyan)]"
              >
                {copied ? (
                  <>
                    <CheckIcon className="h-4 w-4 text-[var(--emerald)]" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-4 w-4" />
                    <span>Copy Email</span>
                  </>
                )}
              </button>

              <a
                href={`mailto:${profile.email}`}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]/60 px-4 text-sm font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
              >
                <MailIcon className="h-4 w-4 text-[var(--cyan)]" />
                <span className="font-mono text-xs">{profile.email}</span>
              </a>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--border)] pt-6 text-sm text-[var(--fg-muted)]">
            <a
              href={profile.phoneHref}
              className="inline-flex items-center gap-2 rounded-sm font-mono text-xs transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <PhoneIcon className="h-3.5 w-3.5 text-[var(--emerald)]" />
              {profile.phoneDisplay}
            </a>

            <a
              href={profile.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-sm transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <LinkedInIcon className="h-3.5 w-3.5 text-[var(--cyan)]" />
              LinkedIn
            </a>

            <a
              href={profile.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-sm transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <GitHubIcon className="h-3.5 w-3.5 text-[var(--violet)]" />
              GitHub
            </a>

            <a
              href={profile.resumeUrl}
              download
              className="inline-flex items-center gap-2 rounded-sm transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <DownloadIcon className="h-3.5 w-3.5 text-[var(--cyan)]" />
              Resume PDF
            </a>
          </div>
        </div>

        <div className="mt-6 flex flex-col gap-1 px-2 text-xs text-[var(--fg-subtle)] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {profile.name} · {profile.shortLocation}
          </p>
          <p>{portfolio.footerNote}</p>
        </div>
      </div>
    </footer>
  );
}
