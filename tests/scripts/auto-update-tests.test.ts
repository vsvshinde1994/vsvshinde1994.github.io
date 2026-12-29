import { describe, expect, it } from "vitest";
import {
  buildVitestCoverageArgs,
  filterMeasurableSourceFiles,
} from "../../scripts/check-coverage.mjs";
import {
  findRelatedTests,
  isAllowedTestPath,
  isUiOrRouteChange,
} from "../../scripts/auto-update-tests.mjs";

describe("check-coverage helpers", () => {
  it("filters to measurable TypeScript source files and deduplicates", () => {
    expect(
      filterMeasurableSourceFiles([
        "src/components/Hero.tsx",
        "src/components/Hero.tsx",
        "src/app/layout.tsx",
        "src/app/globals.css",
        "src/types/env.d.ts",
        "tests/components/Hero.test.tsx",
        "README.md",
      ]),
    ).toEqual(["src/components/Hero.tsx"]);
  });

  it("builds strict 100% coverage Vitest CLI arguments", () => {
    expect(
      buildVitestCoverageArgs(["src/components/Hero.tsx", "src/lib/contentAgent.ts"]),
    ).toEqual([
      "vitest",
      "run",
      "--coverage",
      "--coverage.thresholds.lines=100",
      "--coverage.thresholds.statements=100",
      "--coverage.thresholds.functions=100",
      "--coverage.thresholds.branches=100",
      "--coverage.include=src/components/Hero.tsx",
      "--coverage.include=src/lib/contentAgent.ts",
    ]);
  });
});

describe("auto-update-tests helpers", () => {
  it("allows only test files under tests/ or e2e/", () => {
    expect(isAllowedTestPath("tests/components/Hero.test.tsx")).toBe(true);
    expect(isAllowedTestPath("tests/lib/contentAgent.test.ts")).toBe(true);
    expect(isAllowedTestPath("e2e/portfolio.spec.ts")).toBe(true);

    expect(isAllowedTestPath("src/components/Hero.tsx")).toBe(false);
    expect(isAllowedTestPath(".github/workflows/deploy.yml")).toBe(false);
    expect(isAllowedTestPath(".env.local")).toBe(false);
    expect(isAllowedTestPath("package.json")).toBe(false);
    expect(isAllowedTestPath("../tests/escape.test.ts")).toBe(false);
    expect(isAllowedTestPath("/abs/tests/a.test.ts")).toBe(false);
    expect(isAllowedTestPath("tests/helper.ts")).toBe(false);
  });

  it("maps changed source files to related unit and Playwright specs", () => {
    const related = findRelatedTests(
      ["src/lib/contentAgent.ts", "src/app/event-loop/page.tsx"],
      [
        "tests/lib/contentAgent.test.ts",
        "tests/components/EventLoopGame.test.tsx",
        "e2e/event-loop.spec.ts",
        "e2e/routes.spec.ts",
      ],
    );
    expect(related).toContain("tests/lib/contentAgent.test.ts");
    expect(related).toContain("e2e/event-loop.spec.ts");
  });

  it("identifies UI and page route changes that should trigger E2E verification", () => {
    expect(isUiOrRouteChange(["src/components/Hero.tsx"])).toBe(true);
    expect(isUiOrRouteChange(["src/app/query/page.tsx"])).toBe(true);
    expect(isUiOrRouteChange(["src/app/api/auth/me/route.ts"])).toBe(false);
    expect(isUiOrRouteChange(["src/lib/contentAgent.ts"])).toBe(false);
  });
});
