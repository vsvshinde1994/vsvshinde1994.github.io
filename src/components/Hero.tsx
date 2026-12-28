"use client";

import { usePortfolio } from "@/components/PortfolioPreviewProvider";
import {
  ArrowUpRightIcon,
  DownloadIcon,
  GitHubIcon,
  LinkedInIcon,
  MailIcon,
} from "@/components/Icon";

function CrystalPrism() {
  return (
    <svg
      viewBox="0 0 260 280"
      className="animate-float-slow h-56 w-52 drop-shadow-[0_0_38px_rgba(124,58,237,0.48)] sm:h-64 sm:w-60"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="facetLeft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#a78bfa" stopOpacity="0.92" />
          <stop offset="55%" stopColor="#7c3aed" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#312e81" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id="facetRight" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.88" />
          <stop offset="48%" stopColor="#6366f1" stopOpacity="0.68" />
          <stop offset="100%" stopColor="#0891b2" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id="facetBottom" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4c1d95" stopOpacity="0.88" />
          <stop offset="100%" stopColor="#0e7490" stopOpacity="0.6" />
        </linearGradient>
        <linearGradient id="edgeGlow" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#e9d5ff" stopOpacity="0.95" />
          <stop offset="50%" stopColor="#818cf8" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.95" />
        </linearGradient>
      </defs>

      {/* Main diamond prism facets */}
      <polygon points="130,18 46,128 130,162" fill="url(#facetLeft)" stroke="url(#edgeGlow)" strokeWidth="1.4" />
      <polygon points="130,18 214,128 130,162" fill="url(#facetRight)" stroke="url(#edgeGlow)" strokeWidth="1.4" />
      <polygon points="46,128 130,256 130,162" fill="url(#facetBottom)" stroke="url(#edgeGlow)" strokeWidth="1.3" />
      <polygon points="214,128 130,256 130,162" fill="url(#facetRight)" fillOpacity="0.62" stroke="url(#edgeGlow)" strokeWidth="1.3" />

      {/* Inner highlight facet */}
      <polygon points="130,18 96,122 130,162" fill="#ddd6fe" fillOpacity="0.22" />
      <polygon points="130,18 164,122 130,162" fill="#cffafe" fillOpacity="0.18" />
      <line x1="130" y1="18" x2="130" y2="256" stroke="url(#edgeGlow)" strokeWidth="1.2" opacity="0.8" />

      {/* Tiny satellite octahedrons */}
      <polygon points="24,196 42,174 58,196 42,220" fill="url(#facetLeft)" fillOpacity="0.65" stroke="#c4b5fd" strokeWidth="0.9" />
      <polygon points="204,58 218,40 232,58 218,76" fill="url(#facetRight)" fillOpacity="0.65" stroke="#67e8f9" strokeWidth="0.9" />
    </svg>
  );
}

export function Hero() {
  const { portfolio } = usePortfolio();
  const { profile } = portfolio;

  return (
    <section
      id="top"
      aria-labelledby="hero-heading"
      className="relative overflow-hidden border-b border-[var(--border)] py-16 sm:py-20 lg:py-24"
    >
      {/* Subtle hero radial glows matching the glass aesthetic */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#7c3aed]/20 blur-[110px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 right-10 h-80 w-80 rounded-full bg-[#22d3ee]/15 blur-[100px]"
      />

      <div className="relative mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-[1.08fr_1fr] lg:gap-10">
        {/* Left column: bold typography & CTAs */}
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3.5 py-1.5 backdrop-blur-md">
            <span
              className="h-2 w-2 rounded-full bg-[var(--emerald)] shadow-[0_0_8px_var(--emerald)]"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-[var(--fg-muted)]">
              {profile.availabilityLabel} · {profile.shortLocation}
            </span>
          </div>

          <h1
            id="hero-heading"
            className="mt-6 text-4xl font-extrabold leading-[1.08] tracking-tight text-[var(--fg)] sm:text-5xl lg:text-[54px]"
          >
            Building Digital{" "}
            <span className="text-gradient">Experiences</span> That Make an Impact
          </h1>

          <p className="mt-4 text-base font-medium text-[var(--fg-muted)] sm:text-lg">
            {profile.headline} ·{" "}
            <span className="text-[var(--cyan)]">React, TypeScript & GenAI</span>
          </p>

          <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[var(--fg-muted)]">
            {profile.valueProp}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a
              href="#projects"
              className="cta-glow inline-flex h-11 items-center gap-2 rounded-xl bg-[var(--cta-bg)] px-5 text-sm font-semibold text-[var(--cta-fg)] transition-all hover:bg-[var(--cta-bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cyan)]"
            >
              View Projects
              <ArrowUpRightIcon className="h-4 w-4" />
            </a>

            <a
              href={profile.resumeUrl}
              download
              className="glass-panel inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold text-[var(--fg)] transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <DownloadIcon className="h-4 w-4 text-[var(--cyan)]" />
              Download Resume
            </a>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <a
              href={profile.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <LinkedInIcon className="h-3.5 w-3.5 text-[var(--cyan)]" />
              LinkedIn
            </a>

            <a
              href={profile.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <GitHubIcon className="h-3.5 w-3.5 text-[var(--violet)]" />
              GitHub
            </a>

            <a
              href={`mailto:${profile.email}`}
              className="glass-panel inline-flex h-9 items-center gap-2 rounded-lg px-3 text-xs font-medium text-[var(--fg-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--fg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--violet)]"
            >
              <MailIcon className="h-3.5 w-3.5 text-[var(--emerald)]" />
              <span className="font-mono text-[11px]">{profile.email}</span>
            </a>
          </div>
        </div>

        {/* Right column: signature futuristic glassmorphic visual cluster */}
        <div className="relative mx-auto w-full max-w-lg lg:max-w-none">
          <div className="grid grid-cols-12 gap-3 sm:gap-4">
            {/* Floating geometric crystal center-left */}
            <div className="col-span-12 flex items-center justify-center rounded-2xl border border-[var(--border)] bg-gradient-to-br from-[#7c3aed]/12 via-transparent to-[#22d3ee]/10 p-4 backdrop-blur-md sm:col-span-7 sm:row-span-2">
              <div className="relative flex w-full flex-col items-center justify-center">
                <CrystalPrism />
                {/* Mini floating glass code snippet overlaid at bottom */}
                <div className="w-full rounded-xl border border-[var(--border)] bg-[var(--code-bg)] p-3 text-[11px] text-[var(--code-fg)] shadow-lg">
                  <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-mono text-[10px] text-slate-400">
                    <span>&lt;/&gt; architecture.ts</span>
                    <span className="text-cyan-400">strict</span>
                  </div>
                  <pre className="mt-2 overflow-x-auto font-mono leading-relaxed text-[10.5px]">
                    <code>
                      <span className="text-violet-400">export const</span>{" "}
                      <span className="text-cyan-300">stack</span> = {"{\n"}
                      {"  "}ui: <span className="text-emerald-300">&apos;React · TypeScript&apos;</span>,{"\n"}
                      {"  "}systems: <span className="text-emerald-300">&apos;Design Tokens&apos;</span>,{"\n"}
                      {"  "}ai: <span className="text-emerald-300">&apos;gemini-rag-eval&apos;</span>{"\n"}
                      {"};"}
                    </code>
                  </pre>
                </div>
              </div>
            </div>

            {/* Right stacked stat tiles */}
            <div className="glass-panel glass-panel-hover col-span-6 flex flex-col justify-between rounded-2xl p-4 sm:col-span-5">
              <span className="font-mono text-[11px] text-[var(--fg-subtle)]">
                Experience
              </span>
              <div className="mt-2">
                <p className="text-3xl font-extrabold tracking-tight text-[var(--fg)]">
                  10+
                </p>
                <p className="text-xs text-[var(--fg-muted)]">
                  Years Engineering
                </p>
              </div>
            </div>

            <div className="glass-panel glass-panel-hover col-span-6 flex flex-col justify-between rounded-2xl p-4 sm:col-span-5">
              <span className="font-mono text-[11px] text-[var(--fg-subtle)]">
                Enterprise
              </span>
              <div className="mt-2">
                <p className="text-2xl font-extrabold tracking-tight text-gradient">
                  Ex-Zscaler
                </p>
                <p className="text-xs text-[var(--fg-muted)]">
                  DSPM & Nimbus Core
                </p>
              </div>
            </div>

            {/* Bottom wide glass performance sparkline card */}
            <div className="glass-panel glass-panel-hover col-span-12 rounded-2xl p-4 sm:p-5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <span className="font-mono text-[11px] text-[var(--fg-subtle)]">
                    Performance & Velocity Impact
                  </span>
                  <p className="mt-1 text-2xl font-extrabold tracking-tight text-[var(--fg)]">
                    ~25–30%
                  </p>
                  <p className="text-xs text-[var(--emerald)]">
                    Faster delivery & leaner bundles
                  </p>
                </div>

                <svg
                  viewBox="0 0 180 54"
                  className="h-14 w-36 shrink-0 sm:w-44"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.38" />
                      <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id="sparkLine" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#8b5cf6" />
                      <stop offset="100%" stopColor="#22d3ee" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 4 46 C 24 44, 34 36, 52 38 C 72 40, 86 24, 108 26 C 128 28, 146 14, 174 8 L 174 52 L 4 52 Z"
                    fill="url(#sparkFill)"
                  />
                  <path
                    d="M 4 46 C 24 44, 34 36, 52 38 C 72 40, 86 24, 108 26 C 128 28, 146 14, 174 8"
                    fill="none"
                    stroke="url(#sparkLine)"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <circle cx="174" cy="8" r="3.5" fill="#22d3ee" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
