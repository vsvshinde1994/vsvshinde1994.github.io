import { describe, expect, it, vi, afterEach } from "vitest";
import { portfolio as basePortfolio, type PortfolioData } from "@/data/portfolio";
import {
  applyPortfolioPatch,
  computeCompactLineDiff,
  getAgentApiBaseUrl,
  isValidPortfolioPatch,
  parseLocalInstruction,
  parsePeriod,
  renderPortfolioTs,
  validatePortfolio,
} from "@/lib/contentAgent";

function cloneBase(): PortfolioData {
  return structuredClone(basePortfolio);
}

describe("parsePeriod", () => {
  it("parses MM/YYYY – Present with en-dash", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-29T10:00:00Z"));
    expect(parsePeriod("06/2021 – Present")).toEqual({
      startYear: 2021,
      startMonth: 6,
      endYear: 2026,
      endMonth: 12,
      isPresent: true,
    });
    vi.useRealTimers();
  });

  it("parses MM/YYYY - MM/YYYY and YYYY – YYYY ranges", () => {
    expect(parsePeriod("09/2019 - 06/2021")).toEqual({
      startYear: 2019,
      startMonth: 9,
      endYear: 2021,
      endMonth: 6,
      isPresent: false,
    });
    expect(parsePeriod("2012 – 2016")).toEqual({
      startYear: 2012,
      startMonth: 1,
      endYear: 2016,
      endMonth: 12,
      isPresent: false,
    });
  });

  it("returns null for malformed or out-of-range dates", () => {
    expect(parsePeriod("June 2021")).toBeNull();
    expect(parsePeriod("13/2021 - 01/2022")).toBeNull();
    expect(parsePeriod("1900 - 2020")).toBeNull();
    expect(parsePeriod("foo - bar")).toBeNull();
    expect(parsePeriod("2018 - 2020 - 2022")).toBeNull();
  });
});

describe("validatePortfolio", () => {
  it("reports no errors or placeholder repo URL warnings on the shipped portfolio", () => {
    const issues = validatePortfolio(basePortfolio);
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues.some((i) => i.code === "PLACEHOLDER_REPO_URL")).toBe(false);
  });

  it("flags a placeholder repo URL warning when a project links to the profile root", () => {
    const data = cloneBase();
    data.projects[0].githubUrl = "https://github.com/vsvshinde1994";
    const issues = validatePortfolio(data);
    expect(issues.some((i) => i.code === "PLACEHOLDER_REPO_URL")).toBe(true);
  });

  it("flags duplicate, missing, inverted, unparseable, and overlapping experience entries", () => {
    const data = cloneBase();
    const first = structuredClone(data.experience[0]);
    data.experience.push(first);
    data.experience.push({
      company: "",
      role: "Engineer",
      period: "not-a-date",
      location: "Remote",
      highlights: [],
      tags: [],
    });
    data.experience.push({
      company: "Inverted Corp",
      role: "Lead",
      period: "08/2022 - 01/2020",
      location: "Pune",
      highlights: [],
      tags: [],
    });
    data.experience.push({
      company: "Overlap Inc",
      role: "Architect",
      period: "01/2022 - 05/2022",
      location: "Pune",
      highlights: [],
      tags: [],
    });

    const codes = validatePortfolio(data).map((i) => i.code);
    expect(codes).toContain("DUPLICATE_EXPERIENCE");
    expect(codes).toContain("MISSING_EXPERIENCE_FIELD");
    expect(codes).toContain("UNPARSEABLE_PERIOD");
    expect(codes).toContain("INVERTED_DATE_RANGE");
    expect(codes).toContain("OVERLAPPING_EXPERIENCE_DATES");
  });

  it("flags duplicate project IDs/titles, duplicate skills, and inverted education dates", () => {
    const data = cloneBase();
    data.projects.push({ ...data.projects[0] });
    data.projects.push({
      id: "",
      title: "",
      subtitle: "Missing",
      problem: "P",
      architecture: "A",
      outcome: "O",
      tags: [],
    });
    data.skills[0].skills.push(data.skills[0].skills[0].toLowerCase());
    data.education.period = "2020 – 2016";

    const codes = validatePortfolio(data).map((i) => i.code);
    expect(codes).toContain("DUPLICATE_PROJECT_ID");
    expect(codes).toContain("DUPLICATE_PROJECT_TITLE");
    expect(codes).toContain("MISSING_PROJECT_FIELD");
    expect(codes).toContain("DUPLICATE_SKILL");
    expect(codes).toContain("INVERTED_EDUCATION_DATES");
  });
});

describe("applyPortfolioPatch", () => {
  it("applies every supported operation without mutating the original portfolio", () => {
    const original = cloneBase();
    const snapshot = structuredClone(original);

    const updated = applyPortfolioPatch(original, {
      summary: "Multi-op test",
      operations: [
        { type: "update_profile", fields: { headline: "Principal UI Architect" } },
        {
          type: "add_experience",
          prepend: true,
          item: {
            company: "Acme Cloud",
            role: "Principal Engineer",
            period: "01/2027 – Present",
            location: "Remote",
            highlights: ["Led design system v2"],
            tags: ["React"],
          },
        },
        {
          type: "update_experience",
          company: "zscaler",
          fields: { location: "Pune / Hybrid" },
          addHighlight: "Built test harness",
          addTag: "Vitest",
        },
        {
          type: "add_project",
          prepend: false,
          item: {
            id: "",
            title: "My Cool Eval Tool!",
            subtitle: "Testing",
            problem: "Problem",
            architecture: "Architecture",
            outcome: "Outcome",
            tags: ["Playwright"],
          },
        },
        {
          type: "update_project",
          match: "gemini-rag-eval",
          fields: { status: "Production" },
          addTag: "Vitest",
        },
        {
          type: "add_skill",
          category: "Tooling & Quality",
          skills: ["Vitest", "React Testing Library", "Playwright"],
        },
        {
          type: "add_skill",
          category: "Testing Strategy",
          skills: ["E2E", "A11y"],
        },
        {
          type: "update_education",
          fields: { location: "Pune, Maharashtra" },
        },
        {
          type: "add_metric",
          item: { value: "99%", label: "Test Confidence" },
        },
      ],
    });

    // Immutability check
    expect(original).toEqual(snapshot);

    expect(updated.profile.headline).toBe("Principal UI Architect");
    expect(updated.experience[0].company).toBe("Acme Cloud");
    const zscaler = updated.experience.find((e) => e.company === "Zscaler")!;
    expect(zscaler.location).toBe("Pune / Hybrid");
    expect(zscaler.highlights).toContain("Built test harness");
    expect(zscaler.tags).toContain("Vitest");
    expect(updated.projects.at(-1)?.id).toBe("my-cool-eval-tool");
    expect(
      updated.projects.find((p) => p.id === "gemini-rag-eval")?.status,
    ).toBe("Production");
    expect(
      updated.projects.find((p) => p.id === "gemini-rag-eval")?.tags,
    ).toContain("Vitest");
    const tooling = updated.skills.find((s) => s.category === "Tooling & Quality")!;
    expect(tooling.skills.filter((s) => s === "Playwright")).toHaveLength(1);
    expect(tooling.skills).toContain("Vitest");
    expect(updated.skills.find((s) => s.category === "Testing Strategy")?.skills).toEqual([
      "E2E",
      "A11y",
    ]);
    expect(updated.education.location).toBe("Pune, Maharashtra");
    expect(updated.metrics.at(-1)).toEqual({
      value: "99%",
      label: "Test Confidence",
    });
  });
  it("handles unmatched updates, duplicate tags, blank project titles, and add_project/experience edge cases", () => {
    const data = cloneBase();
    const updated = applyPortfolioPatch(data, {
      summary: "Edge cases",
      operations: [
        {
          type: "add_experience",
          prepend: false,
          item: {
            company: "Legacy Co",
            role: "Intern",
            period: "01/2015 – 06/2016",
            location: "Pune",
            highlights: [],
            tags: [],
          },
        },
        {
          type: "update_experience",
          company: "NonExistent",
          fields: { role: "Ghost" },
        },
        {
          type: "update_experience",
          company: "Zscaler",
          fields: {},
          addTag: "React", // already present
        },
        {
          type: "add_project",
          item: {
            id: "  ",
            title: "!!!",
            subtitle: "Empty slug",
            problem: "P",
            architecture: "A",
            outcome: "O",
            tags: [],
          },
        },
        {
          type: "update_project",
          match: "does-not-exist",
          fields: { status: "Archived" },
        },
        {
          type: "update_project",
          match: "gemini-rag-eval",
          fields: {},
          addTag: "RAG", // already present
        },
        {
          type: "add_skill",
          category: "New Group",
          skills: ["A", "  "],
          description: "Custom description",
        },
      ],
    });
    expect(updated.projects[0].id).toBe("new-project");
    expect(updated.skills.at(-1)?.description).toBe("Custom description");
  });
});

describe("parseLocalInstruction", () => {
  it("parses supported natural-language commands", () => {
    expect(
      parseLocalInstruction("Update my headline to 'Staff Frontend Engineer'", basePortfolio),
    ).toEqual({
      summary: 'Update profile headline to "Staff Frontend Engineer"',
      operations: [
        { type: "update_profile", fields: { headline: "Staff Frontend Engineer" } },
      ],
    });

    expect(
      parseLocalInstruction("Set subheadline to Next.js & AI", basePortfolio)
        ?.operations[0],
    ).toEqual({
      type: "update_profile",
      fields: { subheadline: "Next.js & AI" },
    });

    expect(
      parseLocalInstruction("Change availability to Open in Q2", basePortfolio)
        ?.operations[0],
    ).toEqual({
      type: "update_profile",
      fields: { availabilityLabel: "Open in Q2" },
    });

    expect(
      parseLocalInstruction("Update my Zscaler role to Principal SDE", basePortfolio)
        ?.operations[0],
    ).toEqual({
      type: "update_experience",
      company: "Zscaler",
      fields: { role: "Principal SDE" },
    });

    expect(
      parseLocalInstruction("Add skills Vitest, RTL to Tooling & Quality", basePortfolio)
        ?.operations[0],
    ).toEqual({
      type: "add_skill",
      category: "Tooling & Quality",
      skills: ["Vitest", "RTL"],
    });

    expect(
      parseLocalInstruction("Add project TraceLab: Visual trace debugger", basePortfolio)
        ?.operations[0],
    ).toMatchObject({
      type: "add_project",
      prepend: true,
      item: {
        id: "tracelab",
        title: "TraceLab",
        problem: "Visual trace debugger",
      },
    });

    expect(
      parseLocalInstruction("Add highlight to MangoApps: Cut bundle by 30%", basePortfolio)
        ?.operations[0],
    ).toEqual({
      type: "update_experience",
      company: "MangoApps",
      fields: {},
      addHighlight: "Cut bundle by 30%",
    });
  });

  it("returns null for empty or unrecognized instructions", () => {
    expect(parseLocalInstruction("   ", basePortfolio)).toBeNull();
    expect(parseLocalInstruction("Change the theme to neon pink", basePortfolio)).toBeNull();
    expect(parseLocalInstruction("Update my UnknownCo role to CTO", basePortfolio)).toBeNull();
    expect(parseLocalInstruction("Add highlight to UnknownCo: did stuff", basePortfolio)).toBeNull();
  });
});

describe("isValidPortfolioPatch", () => {
  it("accepts valid patch shapes and rejects invalid ones", () => {
    expect(
      isValidPortfolioPatch({
        summary: "Update headline",
        operations: [{ type: "update_profile", fields: { headline: "Hi" } }],
      }),
    ).toBe(true);
    expect(isValidPortfolioPatch(null)).toBe(false);
    expect(isValidPortfolioPatch({ summary: 123, operations: [] })).toBe(false);
    expect(isValidPortfolioPatch({ summary: "x", operations: [null] })).toBe(false);
    expect(
      isValidPortfolioPatch({
        summary: "Bad op",
        operations: [{ type: "delete_everything" }],
      }),
    ).toBe(false);
  });
});

describe("renderPortfolioTs & getAgentApiBaseUrl", () => {
  const originalBase = process.env.NEXT_PUBLIC_AGENT_API_URL;

  afterEach(() => {
    if (originalBase === undefined) {
      delete process.env.NEXT_PUBLIC_AGENT_API_URL;
    } else {
      process.env.NEXT_PUBLIC_AGENT_API_URL = originalBase;
    }
  });

  it("renders valid TypeScript exporting the serialized portfolio data", () => {
    const output = renderPortfolioTs(basePortfolio);
    expect(output).toContain("export interface PortfolioData");
    expect(output).toContain("export const portfolio: PortfolioData =");
    expect(output).toContain(`"name": "${basePortfolio.profile.name}"`);
  });

  it("strips trailing slashes from NEXT_PUBLIC_AGENT_API_URL", () => {
    process.env.NEXT_PUBLIC_AGENT_API_URL = "https://example.vercel.app///";
    expect(getAgentApiBaseUrl()).toBe("https://example.vercel.app");

    delete process.env.NEXT_PUBLIC_AGENT_API_URL;
    expect(getAgentApiBaseUrl()).toBe("");
  });
});

describe("computeCompactLineDiff", () => {
  it("returns empty diff for identical content", () => {
    expect(computeCompactLineDiff("a\nb\nc", "a\nb\nc")).toEqual({
      lines: [],
      added: 0,
      removed: 0,
      truncated: false,
    });
  });

  it("computes additions, deletions, context, and gap markers", () => {
    const original = Array.from({ length: 12 }, (_, i) => `line ${i + 1}`).join("\n");
    const updated = original
      .replace("line 2", "line TWO")
      .replace("line 11", "line ELEVEN");

    const diff = computeCompactLineDiff(original, updated, 1);
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(2);
    expect(diff.truncated).toBe(false);
    expect(diff.lines.some((l) => l.kind === "del" && l.text === "line 2")).toBe(true);
    expect(diff.lines.some((l) => l.kind === "add" && l.text === "line TWO")).toBe(true);
    expect(diff.lines.some((l) => l.kind === "gap")).toBe(true);
  });

  it("truncates very large diff regions", () => {
    const oldText = Array.from({ length: 420 }, (_, i) => `old-${i}`).join("\n");
    const newText = Array.from({ length: 420 }, (_, i) => `new-${i}`).join("\n");
    const diff = computeCompactLineDiff(oldText, newText);
    expect(diff.truncated).toBe(true);
    expect(diff.added).toBe(420);
    expect(diff.removed).toBe(420);
    expect(diff.lines).toHaveLength(120);

    // Also cover empty original / updated inputs, trailing additions, and trailing deletions
    const fromEmpty = computeCompactLineDiff("", "a\nb");
    expect(fromEmpty.added).toBe(2);
    const toEmpty = computeCompactLineDiff("a\nb", "");
    expect(toEmpty.removed).toBe(2);
    const insertMid = computeCompactLineDiff("a\nc", "a\nb\nc\nd");
    expect(insertMid.added).toBe(2);
    const delAndAdd = computeCompactLineDiff("x\nmid\nz\nend", "x\nn1\nn2\nn3\nend");
    expect(delAndAdd.added).toBe(3);
    expect(delAndAdd.removed).toBe(2);
    const truncNewOnly = computeCompactLineDiff(
      Array.from({ length: 50 }, (_, i) => `old-${i}`).join("\n"),
      Array.from({ length: 3300 }, (_, i) => `new-${i}`).join("\n"),
    );
    expect(truncNewOnly.truncated).toBe(true);
    const truncSmall = computeCompactLineDiff(
      Array.from({ length: 405 }, () => "a").join("\n"),
      Array.from({ length: 405 }, () => "b").join("\n"),
    );
    expect(truncSmall.truncated).toBe(true);
    // Cover DP midDiff branch where dp[i+1][j] < dp[i][j+1] and remaining new lines loop
    const lcsAdd = computeCompactLineDiff("a\nb\nc\nd", "a\nx\nb\ny\nc\nz\nw");
    expect(lcsAdd.added).toBeGreaterThan(0);
    expect(lcsAdd.removed).toBeGreaterThan(0);
    const smallTrunc = computeCompactLineDiff(
      Array.from({ length: 10 }, () => "a").join("\n"),
      Array.from({ length: 10 }, () => "b").join("\n"),
    );
    expect(smallTrunc.truncated).toBe(false);
  });
});
