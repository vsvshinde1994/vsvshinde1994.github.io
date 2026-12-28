"use client";

import Link from "next/link";
import { usePortfolio } from "@/components/PortfolioPreviewProvider";

export default function CvPrintPage() {
  const { portfolio, isDraftActive } = usePortfolio();
  const { profile, experience, education, projects, skills, metrics } = portfolio;

  return (
    <div className="min-h-screen bg-slate-100 py-8 text-slate-900 print:bg-white print:py-0">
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

      <article className="cv-sheet mx-auto max-w-[210mm] rounded-xl border border-slate-200 bg-white p-8 shadow-sm print:max-w-none print:rounded-none print:border-none print:p-0 print:shadow-none">
        {/* Header */}
        <header className="border-b border-slate-200 pb-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                {profile.name}
              </h1>
              <p className="text-sm font-semibold text-indigo-700">
                {profile.headline}
              </p>
              <p className="text-xs text-slate-600">{profile.subheadline}</p>
            </div>
            <div className="space-y-0.5 text-right font-mono text-[10.5px] text-slate-600">
              <p>{profile.email}</p>
              <p>{profile.phoneDisplay}</p>
              <p>{profile.shortLocation}</p>
              <p>{profile.githubUrl.replace(/^https:\/\//, "")}</p>
            </div>
          </div>

          <p className="mt-3 text-[11.5px] leading-relaxed text-slate-700">
            {profile.valueProp}
          </p>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {metrics.map((metric) => (
              <div
                key={`${metric.value}-${metric.label}`}
                className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5"
              >
                <div className="text-sm font-bold text-slate-900">
                  {metric.value}
                </div>
                <div className="text-[9.5px] text-slate-600">{metric.label}</div>
              </div>
            ))}
          </div>
        </header>

        {/* Experience */}
        <section className="mt-4">
          <h2 className="border-b border-slate-200 pb-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-indigo-700">
            Experience
          </h2>
          <div className="mt-2.5 space-y-3">
            {experience.map((item) => (
              <div
                key={`${item.company}-${item.period}`}
                className="break-inside-avoid"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[12.5px] font-bold text-slate-900">
                    {item.role}{" "}
                    <span className="font-semibold text-slate-600">
                      · {item.company}
                    </span>
                  </p>
                  <p className="font-mono text-[10px] text-slate-500">
                    {item.period} · {item.location}
                  </p>
                </div>
                {item.summary && (
                  <p className="mt-0.5 text-[10.5px] text-slate-600">
                    {item.summary}
                  </p>
                )}
                <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[10.5px] leading-snug text-slate-700">
                  {item.highlights.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Featured Projects */}
        <section className="mt-4">
          <h2 className="border-b border-slate-200 pb-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-indigo-700">
            Selected Projects
          </h2>
          <div className="mt-2.5 grid grid-cols-2 gap-3">
            {projects.map((project) => (
              <div
                key={project.id}
                className="break-inside-avoid rounded-md border border-slate-200 p-2.5"
              >
                <p className="text-[11.5px] font-bold text-slate-900">
                  {project.title}
                </p>
                <p className="text-[9.5px] font-medium text-indigo-700">
                  {project.subtitle}
                </p>
                <p className="mt-1 text-[10px] leading-snug text-slate-700">
                  {project.outcome}
                </p>
                <p className="mt-1 font-mono text-[9px] text-slate-500">
                  {project.tags.join(" · ")}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Skills & Education */}
        <section className="mt-4 grid grid-cols-2 gap-4 break-inside-avoid">
          <div>
            <h2 className="border-b border-slate-200 pb-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-indigo-700">
              Skills
            </h2>
            <div className="mt-2 space-y-1.5 text-[10px]">
              {skills.map((group) => (
                <p key={group.category} className="text-slate-700">
                  <strong className="text-slate-900">{group.category}:</strong>{" "}
                  {group.skills.join(", ")}
                </p>
              ))}
            </div>
          </div>

          <div>
            <h2 className="border-b border-slate-200 pb-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-indigo-700">
              Education
            </h2>
            <div className="mt-2 text-[10.5px] text-slate-700">
              <p className="font-bold text-slate-900">{education.degree}</p>
              <p>{education.institution}</p>
              <p className="font-mono text-[9.5px] text-slate-500">
                {education.period} · {education.location}
              </p>
            </div>
          </div>
        </section>
      </article>
    </div>
  );
}
