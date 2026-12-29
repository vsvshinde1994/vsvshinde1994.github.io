import { describe, expect, it } from "vitest";
import { portfolio } from "@/data/portfolio";

describe("portfolio data", () => {
  it("should export a valid portfolio data structure", () => {
    expect(portfolio).toBeDefined();
    expect(portfolio.profile.name).toBe("Vishal Shinde");
    expect(portfolio.profile.email).toBe("vsvshinde15@gmail.com");
    expect(portfolio.profile.githubUrl).toBe("https://github.com/vsvshinde1994");
  });

  it("reflects the updated githubUrl for the gemini-rag-eval project", () => {
    const geminiProject = portfolio.projects.find((p) => p.id === "gemini-rag-eval");
    expect(geminiProject).toBeDefined();
    expect(geminiProject?.githubUrl).toBe(
      "https://github.com/vsvshinde1994/vsvshinde1994.github.io",
    );
  });

  it("contains required sections with content", () => {
    expect(portfolio.metrics.length).toBeGreaterThan(0);
    expect(portfolio.experience.length).toBeGreaterThan(0);
    expect(portfolio.projects.length).toBeGreaterThan(0);
    expect(portfolio.skills.length).toBeGreaterThan(0);
    expect(portfolio.education.degree).toBeDefined();
    expect(typeof portfolio.footerNote).toBe("string");
  });

  it("has valid URL formats for profile links", () => {
    expect(portfolio.profile.linkedinUrl).toContain("linkedin.com/in/");
    expect(portfolio.profile.resumeUrl).toContain(".pdf");
    expect(portfolio.profile.phoneHref).toContain("tel:");
  });
});
