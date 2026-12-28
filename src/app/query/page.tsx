"use client";

import { useState } from "react";
import Link from "next/link";
import { useProjectsQuery } from "@/hooks/useProjectsQuery";

export default function QueryDemoPage() {
  const [search, setSearch] = useState("");
  const {
    data: projects = [],
    isPending,
    isFetching,
    isPlaceholderData,
    isError,
    error,
    dataUpdatedAt,
    refetch,
  } = useProjectsQuery(search);

  const lastUpdated = dataUpdatedAt
    ? new Date(dataUpdatedAt).toLocaleTimeString()
    : "—";

  return (
    <main className="min-h-screen bg-[var(--bg)] p-8 text-[var(--fg)]">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/"
          className="font-mono text-xs text-[var(--cyan)] hover:underline"
        >
          ← Back to portfolio
        </Link>

        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          TanStack Query Sandbox
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          Fetches projects via{" "}
          <code className="font-mono text-[var(--fg)]">useProjectsQuery</code>{" "}
          with per-filter caching (
          <code className="font-mono text-[var(--fg)]">staleTime: 60s</code>),{" "}
          <code className="font-mono text-[var(--fg)]">keepPreviousData</code>,
          and React Query Devtools enabled in development.
        </p>

        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by title, stack, or keyword (e.g. React, RAG)..."
            aria-label="Filter projects"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3.5 py-2 text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--violet)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="shrink-0 cursor-pointer rounded-lg bg-[var(--cta-bg)] px-4 py-2 text-sm font-semibold text-[var(--cta-fg)] transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isFetching ? "Refreshing..." : "Refetch"}
          </button>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[var(--fg-subtle)]">
          <span>
            Status:{" "}
            <strong className="text-[var(--fg)]">
              {isPending
                ? "pending"
                : isFetching
                  ? "fetching"
                  : isPlaceholderData
                    ? "placeholder"
                    : "fresh"}
            </strong>
          </span>
          <span>Results: {projects.length}</span>
          <span>Last updated: {lastUpdated}</span>
        </div>

        {isError ? (
          <div className="mt-6 rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-300">
            Failed to load projects:{" "}
            {error instanceof Error ? error.message : "Unknown error"}
          </div>
        ) : isPending ? (
          <div className="mt-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)]"
              />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <p className="mt-6 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--fg-muted)]">
            No projects match &ldquo;{search}&rdquo;.
          </p>
        ) : (
          <ul
            className={`mt-6 space-y-3 transition-opacity ${
              isPlaceholderData ? "opacity-60" : "opacity-100"
            }`}
          >
            {projects.map((project) => (
              <li
                key={project.id}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="font-semibold text-[var(--fg)]">
                    {project.title}
                  </h2>
                  {project.status && (
                    <span className="shrink-0 font-mono text-[11px] text-[var(--cyan)]">
                      {project.status}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-xs text-[var(--fg-subtle)]">
                  {project.subtitle}
                </p>
                <p className="mt-2 text-sm text-[var(--fg-muted)]">
                  {project.outcome}
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {project.tags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-[var(--border)] px-2 py-0.5 font-mono text-[11px] text-[var(--fg-muted)]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
