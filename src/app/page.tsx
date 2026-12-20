import { ContactFooter } from "@/components/ContactFooter";
import { ExperienceTimeline } from "@/components/ExperienceTimeline";
import { FeaturedProjects } from "@/components/FeaturedProjects";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { SkillsMatrix } from "@/components/SkillsMatrix";

export default function HomePage() {
  return (
    <div className="ambient-canvas min-h-screen bg-[var(--bg)] text-[var(--fg)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-[var(--cta-bg)] focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-[var(--cta-fg)]"
      >
        Skip to content
      </a>

      <Header />

      <main id="main-content">
        <Hero />
        <ExperienceTimeline />
        <FeaturedProjects />
        <SkillsMatrix />
      </main>

      <ContactFooter />
    </div>
  );
}
