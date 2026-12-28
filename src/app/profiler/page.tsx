"use client";

import { useState } from "react";
import Link from "next/link";

function HeavyList() {
  // Intentional artificial slowdown so you can compare against /profiler/optimized
  // in React DevTools Profiler.
  // eslint-disable-next-line react-hooks/purity
  const start = performance.now();
  // eslint-disable-next-line react-hooks/purity
  while (performance.now() - start < 200) {} // Blocks for ~200ms on every render

  return (
    <p className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--fg-muted)]">
      I am an unmemoized heavy list component (I re-render every time count
      changes).
    </p>
  );
}

export default function ProfilerPage() {
  const [count, setCount] = useState(0);

  return (
    <main className="min-h-screen bg-[var(--bg)] p-8 text-[var(--fg)]">
      <div className="mx-auto max-w-xl">
        <div className="flex items-center gap-4">
          <Link
            href="/"
            className="font-mono text-xs text-[var(--cyan)] hover:underline"
          >
            ← Back to portfolio
          </Link>
          <Link
            href="/profiler/optimized"
            className="font-mono text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] hover:underline"
          >
            Compare with optimized /profiler/optimized
          </Link>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          React Profiler Sandbox (Unoptimized)
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          <code className="font-mono text-[var(--fg)]">HeavyList</code> is not
          memoized, so clicking the button triggers its ~200ms render on every
          state update.
        </p>

        <div className="mt-6">
          <button
            type="button"
            onClick={() => setCount((c) => c + 1)}
            className="cursor-pointer rounded-lg bg-[var(--cta-bg)] px-4 py-2 text-sm font-semibold text-[var(--cta-fg)] transition-opacity hover:opacity-90"
          >
            Count: {count}
          </button>

          <HeavyList />
        </div>
      </div>
    </main>
  );
}
