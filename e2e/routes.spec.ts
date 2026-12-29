import { expect, test } from "@playwright/test";

test.describe("Secondary portfolio routes", () => {
  test("renders printable CV view with executive header and experience", async ({
    page,
  }) => {
    await page.goto("/cv/");
    await expect(
      page.getByRole("heading", { level: 1, name: "Vishal Shinde" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /print \/ save as pdf/i }),
    ).toBeVisible();
    await expect(page.getByText("· Zscaler")).toBeVisible();
  });

  test("filters and refetches projects in the TanStack Query sandbox", async ({
    page,
  }) => {
    await page.goto("/query/");
    await expect(
      page.getByRole("heading", { level: 1, name: /tanstack query sandbox/i }),
    ).toBeVisible();

    await expect(page.getByText("fresh")).toBeVisible();

    const search = page.getByRole("searchbox", { name: /filter projects/i });
    await search.fill("gemini-rag");
    await expect(page.getByText("Results: 1")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 2, name: "gemini-rag-eval" }),
    ).toBeVisible();

    await search.fill("no-match-term-999");
    await expect(page.getByText(/no projects match/i)).toBeVisible();
  });

  test("renders embedded Content Agent page with mocked status", async ({
    page,
  }) => {
    await page.route("**/api/content-agent/status", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          configured: true,
          llmProvider: "fallback",
          githubReady: false,
          repo: "vsvshinde1994/vsvshinde1994.github.io",
        }),
      }),
    );
    await page.route("**/api/auth/me", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          authenticated: false,
          login: null,
          oauthConfigured: false,
        }),
      }),
    );

    await page.goto("/agent/");
    await expect(
      page.getByRole("link", { name: /back to live portfolio/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /open printable cv/i }),
    ).toBeVisible();
  });

  test("navigates between unoptimized and optimized Profiler sandboxes", async ({
    page,
  }) => {
    await page.goto("/profiler/");
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /react profiler sandbox \(unoptimized\)/i,
      }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Count: 0" }).click();
    await expect(page.getByRole("button", { name: "Count: 1" })).toBeVisible();

    await page
      .getByRole("link", { name: /compare with optimized \/profiler\/optimized/i })
      .click();
    await expect(page).toHaveURL(/\/profiler\/optimized\/$/);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /react profiler sandbox \(optimized\)/i,
      }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Count: 0" }).click();
    await expect(page.getByRole("button", { name: "Count: 1" })).toBeVisible();
  });
});
