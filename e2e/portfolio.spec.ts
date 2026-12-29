import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.describe("Portfolio home page", () => {
  test("renders core sections without runtime errors or horizontal overflow", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");

    await expect(
      page.getByRole("heading", { level: 1, name: /building digital experiences/i }),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: /selected impact/i })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /featured engineering work/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /technical architecture & stack/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /let's build something exceptional/i }),
    ).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
    expect(errors).toEqual([]);
  });

  test("toggles color theme and persists preference across reloads", async ({
    page,
  }) => {
    await page.goto("/");

    const html = page.locator("html");
    await expect(html).toHaveClass(/\bdark\b/);

    await page.getByRole("button", { name: /toggle color theme/i }).click();
    await expect(html).not.toHaveClass(/\bdark\b/);

    await page.reload();
    await expect(html).not.toHaveClass(/\bdark\b/);
  });

  test("copies email address and updates button feedback", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");

    const copyBtn = page.getByRole("button", { name: /copy vsvshinde15@gmail\.com/i });
    await copyBtn.click();

    await expect(
      page.getByRole("button", { name: /email copied to clipboard/i }),
    ).toContainText("Copied!");
  });

  test("opens and closes the Agent drawer", async ({ page }) => {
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

    await page.goto("/");
    await page.getByRole("button", { name: /^agent$/i }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: /close/i }).click();
    await expect(dialog).toBeHidden();
  });

  test("serves the downloadable resume PDF", async ({ request }) => {
    const res = await request.get("/Vishal_Shinde_Resume.pdf");
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toContain("pdf");
  });

  test("has no critical or serious WCAG accessibility violations (excluding tracked label-content-name-mismatch)", async ({
    page,
  }) => {
    await page.goto("/");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .disableRules(["label-content-name-mismatch"])
      .analyze();

    const blocking = results.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
  });

  test("tracks known WCAG 2.5.3 label-content-name-mismatch issues in ThemeToggle and ContactFooter", async ({
    page,
  }) => {
    test.fail(
      true,
      "Known issues: ThemeToggle aria-label omits visible 'Light'/'Dark' text, and ContactFooter aria-label omits visible 'Copy Email' text.",
    );
    await page.goto("/");
    const results = await new AxeBuilder({ page })
      .withRules(["label-content-name-mismatch"])
      .analyze();

    expect(results.violations, JSON.stringify(results.violations, null, 2)).toEqual([]);
  });
});
