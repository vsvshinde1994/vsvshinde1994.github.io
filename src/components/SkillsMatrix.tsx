import { portfolio } from "@/data/portfolio";

export function SkillsMatrix() {
  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="border-b border-[var(--border)] py-16 sm:py-20"
    >
      <div className="mx-auto max-w-4xl px-5 sm:px-6">
        <div className="flex flex-col gap-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--accent)]">
            03 / Skills
          </span>
          <h2
            id="skills-heading"
            className="text-2xl font-semibold tracking-tight text-[var(--fg)] sm:text-3xl"
          >
            Technical Architecture & Stack
          </h2>
        </div>

        <div className="mt-10 divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {portfolio.skills.map((group) => (
            <div
              key={group.category}
              className="grid grid-cols-1 gap-3 py-5 sm:grid-cols-[210px_1fr] sm:items-start sm:gap-8"
            >
              <div>
                <h3 className="text-sm font-semibold text-[var(--fg)]">
                  {group.category}
                </h3>
                <p className="mt-0.5 text-xs text-[var(--fg-subtle)]">
                  {group.description}
                </p>
              </div>

              <ul className="flex flex-wrap gap-2">
                {group.skills.map((skill) => (
                  <li
                    key={skill}
                    className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-xs text-[var(--fg-muted)]"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
