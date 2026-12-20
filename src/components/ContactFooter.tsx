"use client";

import { useState } from "react";
import { portfolio } from "@/data/portfolio";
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
  const [copied, setCopied] = useState(false);
  const { profile } = portfolio;

  async function handleCopyEmail() {
    try {
      await navigator.clipboard.writeText(profile.email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers or restricted clipboard contexts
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
    <footer id="contact" aria-labelledby="contact-heading" className="py-16 sm:py-20">
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
              04 / Contact
            </span>
            <h2
              id="contact-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-[var(--fg)] sm:text-3xl"
            >
              Let&apos;s talk architecture.
            </h2>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-[var(--fg-muted)]">
              {profile.targetRoles}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopyEmail}
              aria-label={copied ? "Email copied to clipboard" : `Copy ${profile.email}`}
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--cta-bg)] px-4 text-sm font-medium text-[var(--cta-fg)] transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
            >
              {copied ? (
                <>
                  <CheckIcon className="h-4 w-4 text-[var(--emerald)]" />
                  <span>Copied</span>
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
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-4 text-sm font-medium text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
            >
              <MailIcon className="h-4 w-4 text-[var(--fg-muted)]" />
              <span className="font-mono text-xs">{profile.email}</span>
            </a>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-[var(--border)] pt-6 text-sm text-[var(--fg-muted)]">
          <a
            href={profile.phoneHref}
            className="inline-flex items-center gap-2 font-mono text-xs transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm"
          >
            <PhoneIcon className="h-3.5 w-3.5" />
            {profile.phoneDisplay}
          </a>

          <a
            href={profile.linkedinUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm"
          >
            <LinkedInIcon className="h-3.5 w-3.5" />
            LinkedIn
          </a>

          <a
            href={profile.githubUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm"
          >
            <GitHubIcon className="h-3.5 w-3.5" />
            GitHub
          </a>

          <a
            href={profile.resumeUrl}
            download
            className="inline-flex items-center gap-2 transition-colors hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] rounded-sm"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Resume PDF
          </a>
        </div>

        <div className="mt-6 flex flex-col gap-1 text-xs text-[var(--fg-subtle)] sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {profile.name} · {profile.shortLocation}
          </p>
          <p>{portfolio.footerNote}</p>
        </div>
      </div>
    </footer>
  );
}
