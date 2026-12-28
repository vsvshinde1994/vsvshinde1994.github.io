"use client";

import { memo, useState } from "react";
import Link from "next/link";

const HeavyList = memo(function HeavyList() {
  // Same artificial slowdown as /profiler so you can compare in React DevTools Profiler.
  // Because it is memoized and takes no props, it only renders once on mount.
  // eslint-disable-next-line react-hooks/purity
  const start = performance.now();
  // eslint-disable-next-line react-hooks/purity
  while (performance.now() - start < 200) {} // Blocks for ~200ms on initial mount only

  return (
    <p className="mt-4 rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-4 text-sm text-[var(--fg-muted)]">
      I am a memoized heavy list component (I do not re-render when count
      changes).
    </p>
  );
});

export default function OptimizedProfilerPage() {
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
            href="/profiler"
            className="font-mono text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] hover:underline"
          >
            Compare with slow /profiler
          </Link>
        </div>

        <h1 className="mt-4 text-2xl font-bold tracking-tight">
          React Profiler Sandbox (Optimized)
        </h1>
        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          <code className="font-mono text-[var(--fg)]">HeavyList</code> is
          wrapped in <code className="font-mono text-[var(--fg)]">memo</code>,
          so it only runs its ~200ms render once on mount. Clicking the button
          updates state instantaneously without re-rendering{" "}
          <code className="font-mono text-[var(--fg)]">HeavyList</code>.
        </p>

        <div className="mt-6">
          <button
            type="button"
            onClick={() => setCount((c) => c + 1)}
            className="cursor-pointer rounded-lg bg-[var(--cta-bg)] px-4 py-2 text-sm font-semibold text-[var(--cta-fg)] transition-opacity hover:opacity-90"
          >
            Count: {count}
          </button>

          {/* Fix: memoized so it skips re-rendering when count changes */}
          <HeavyList />
        </div>
      </div>
    </main>
  );
}
