import type { Metadata } from "next";
import Link from "next/link";
import { ContentAgentPanel } from "@/components/ContentAgentDrawer";

export const metadata: Metadata = {
  title: "Content & CV Sync Agent | Vishal Shinde",
  description:
    "Live runtime agent to edit portfolio data, validate date/duplicate conflicts, preview CV changes, and open GitHub PRs.",
};

export default function ContentAgentPage() {
  return (
    <main className="ambient-canvas min-h-screen bg-[var(--bg)] px-5 py-10 text-[var(--fg)] sm:px-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="font-mono text-xs text-[var(--cyan)] hover:underline"
          >
            ← Back to live portfolio
          </Link>
          <Link
            href="/cv"
            className="font-mono text-xs text-[var(--fg-muted)] hover:text-[var(--fg)] hover:underline"
          >
            Open Printable CV →
          </Link>
        </div>

        <div className="rounded-3xl border border-[var(--cyan)]/30 bg-[var(--bg-subtle)]/85 p-6 shadow-xl backdrop-blur-md sm:p-8">
          <ContentAgentPanel embedded />
        </div>
      </div>
    </main>
  );
}
