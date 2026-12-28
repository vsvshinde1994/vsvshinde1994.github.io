"use client";

import Link from "next/link";
import { usePortfolio } from "@/components/PortfolioPreviewProvider";

export default function CvPrintPage() {
  const { portfolio, isDraftActive } = usePortfolio();
  const { profile, experience, education, projects, skills, metrics } = portfolio;

  return (
    <div className="min-h-screen bg-slate-200 py-8 text-slate-900 print:min-h-0 print:bg-white print:py-0">
      <div className="mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center justify-between gap-3 px-4 print:hidden">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="font-mono text-xs font-medium text-indigo-700 hover:underline"
          >
            ← Back to portfolio
          </Link>
          {isDraftActive && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-amber-800">
              Showing Live Runtime Draft
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          Print / Save as PDF
        </button>
      </div>

      <article className="cv-sheet mx-auto max-w-[210mm] overflow-hidden rounded-2xl bg-white shadow-xl print:max-w-none print:rounded-none print:shadow-none">
        {/* Styled Executive Header Banner */}
        <header
          className="px-6 py-3.5 text-white"
          style={{
            background:
              "linear-gradient(125deg, #0b1021 0%, #16143a 52%, #0d2a3e 100%)",
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold tracking-tight text-white shadow-md"
                style={{
                  background:
                    "linear-gradient(135deg, #7c3aed 0%, #6366f1 55%, #22d3ee 100%)",
                }}
              >
                VS
              </div>
              <div>
                <h1 className="text-[20px] font-extrabold leading-tight tracking-tight text-white">
                  {profile.name}
                </h1>
                <p className="text-[10.8px] font-semibold text-cyan-300">
                  {profile.headline}
                </p>
                <p className="text-[9.2px] text-slate-300">
                  {profile.subheadline}
                </p>
              </div>
            </div>

            <div className="shrink-0 space-y-0.5 text-right font-mono text-[8.8px] text-slate-200">
              <p>
                <a
                  href={`mailto:${profile.email}`}
                  className="text-white no-underline"
                >
                  {profile.email}
                </a>
              </p>
              <p>{profile.phoneDisplay}</p>
              <p>{profile.shortLocation}</p>
              <p className="text-cyan-300">
                {profile.githubUrl.replace(/^https:\/\//, "")}
              </p>
            </div>
          </div>

          <p className="mt-2 text-[9px] leading-snug text-slate-200">
            {profile.valueProp}
          </p>

          <div className="mt-2 grid grid-cols-3 gap-2">
            {metrics.map((metric) => (
              <div
                key={`${metric.value}-${metric.label}`}
                className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1"
              >
                <div className="text-[12px] font-extrabold leading-tight text-white">
                  {metric.value}
                </div>
                <div className="text-[7.8px] text-slate-300">{metric.label}</div>
              </div>
            ))}
          </div>
        </header>

        {/* Gradient Accent Strip */}
        <div
          className="h-[3px] w-full"
          style={{
            background:
              "linear-gradient(90deg, #7c3aed 0%, #6366f1 50%, #22d3ee 100%)",
          }}
        />

        {/* Main Body */}
        <div className="space-y-2.5 px-6 py-3">
          {/* Experience */}
          <section>
            <div className="mb-1.5 flex items-center gap-2 border-b border-slate-200 pb-0.5">
              <span className="h-2.5 w-1 rounded-full bg-gradient-to-b from-violet-600 to-cyan-500" />
              <h2 className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-indigo-800">
                Experience
              </h2>
            </div>

            <div className="space-y-2">
              {experience.map((item) => (
                <div
                  key={`${item.company}-${item.period}`}
                  className="break-inside-avoid border-l-2 border-indigo-100 pl-2.5"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[10.2px] font-bold text-slate-900">
                      {item.role}{" "}
                      <span className="font-semibold text-violet-700">
                        · {item.company}
                      </span>
                    </p>
                    <p className="shrink-0 font-mono text-[8.2px] font-medium text-slate-500">
                      {item.period} · {item.location}
                    </p>
                  </div>
                  {item.summary && (
                    <p className="mt-0.5 text-[8.4px] leading-tight text-slate-600">
                      {item.summary}
                    </p>
                  )}
                  <ul className="mt-0.5 list-disc space-y-[1.5px] pl-3.5 text-[8.2px] leading-[1.28] text-slate-700">
                    {item.highlights.map((bullet) => (
                      <li key={bullet}>{bullet}</li>
                    ))}
                  </ul>
                  {item.tags.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {item.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded border border-indigo-100 bg-indigo-50/70 px-1.5 py-[0.5px] font-mono text-[6.8px] font-medium text-indigo-800"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Selected Projects */}
          <section className="break-inside-avoid">
            <div className="mb-1.5 flex items-center gap-2 border-b border-slate-200 pb-0.5">
              <span className="h-2.5 w-1 rounded-full bg-gradient-to-b from-violet-600 to-cyan-500" />
              <h2 className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-indigo-800">
                Selected Projects
              </h2>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {projects.map((project) => (
                <div
                  key={project.id}
                  className="break-inside-avoid rounded-lg border border-slate-200 bg-slate-50/70 p-2"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-[9.4px] font-bold text-slate-900">
                      {project.title}
                    </p>
                    {project.status && (
                      <span className="shrink-0 rounded bg-cyan-50 px-1.5 py-[0.5px] font-mono text-[6.6px] font-semibold text-cyan-800">
                        {project.status}
                      </span>
                    )}
                  </div>
                  <p className="text-[7.9px] font-semibold text-violet-700">
                    {project.subtitle}
                  </p>
                  <p className="mt-0.5 text-[7.9px] leading-[1.26] text-slate-700">
                    {project.outcome}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {project.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded border border-slate-200 bg-white px-1.5 py-[0.5px] font-mono text-[6.6px] text-slate-600"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Skills & Education */}
          <section className="grid grid-cols-[1.6fr_0.85fr] gap-3.5 break-inside-avoid">
            <div>
              <div className="mb-1 flex items-center gap-2 border-b border-slate-200 pb-0.5">
                <span className="h-2.5 w-1 rounded-full bg-gradient-to-b from-violet-600 to-cyan-500" />
                <h2 className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-indigo-800">
                  Technical Skills
                </h2>
              </div>
              <div className="space-y-1">
                {skills.map((group) => (
                  <div key={group.category} className="text-[7.8px] leading-snug">
                    <span className="font-bold text-slate-900">
                      {group.category}:
                    </span>{" "}
                    <span className="inline-flex flex-wrap gap-1 align-middle">
                      {group.skills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded border border-slate-200 bg-slate-50 px-1 py-[0.5px] font-mono text-[6.8px] text-slate-700"
                        >
                          {skill}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-1 flex items-center gap-2 border-b border-slate-200 pb-0.5">
                <span className="h-2.5 w-1 rounded-full bg-gradient-to-b from-violet-600 to-cyan-500" />
                <h2 className="font-mono text-[9.5px] font-bold uppercase tracking-widest text-indigo-800">
                  Education
                </h2>
              </div>
              <div className="rounded-lg border border-indigo-100 bg-indigo-50/40 p-2">
                <p className="text-[9px] font-bold text-slate-900">
                  {education.degree}
                </p>
                <p className="mt-0.5 text-[8.2px] font-medium text-slate-700">
                  {education.institution}
                </p>
                <p className="mt-0.5 font-mono text-[7.5px] text-indigo-700">
                  {education.period} · {education.location}
                </p>
              </div>
            </div>
          </section>
        </div>
      </article>
    </div>
  );
}
