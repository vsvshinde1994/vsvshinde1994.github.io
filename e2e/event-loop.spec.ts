import { expect, test } from "@playwright/test";

test.describe("Event Loop Visualizer (/event-loop/)", () => {
  test("traces default script to final console output in exact order", async ({
    page,
  }) => {
    await page.goto("/event-loop/");

    await expect(
      page.getByRole("heading", { level: 1, name: /js event loop visualizer/i }),
    ).toBeVisible();

    await page.getByLabel(/speed/i).fill("0.2");
    await page.getByRole("button", { name: /auto play/i }).click();

    await expect(page.getByText("Complete", { exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("5 logs")).toBeVisible();
    await expect(page.getByText(/execution complete! final console output: a → b → e → c → d/i)).toBeVisible();
  });

  test("completes a Predict & Play round with the correct order", async ({
    page,
  }) => {
    await page.goto("/event-loop/");

    await page.getByRole("tab", { name: /predict & play/i }).click();
    await expect(page.getByText(/predict the output order/i)).toBeVisible();

    for (const token of ["A", "B", "E", "C", "D"]) {
      await page.getByRole("button", { name: token, exact: true }).click();
    }

    await page.getByRole("button", { name: /check answer/i }).click();
    await expect(page.getByRole("status")).toContainText("Spot on! +10 points");
  });

  test("saves an example to localStorage, persists across reloads, and deletes it", async ({
    page,
  }) => {
    await page.goto("/event-loop/");

    await page.getByRole("button", { name: "Save", exact: true }).click();
    const form = page.locator("form");
    await form.getByLabel(/example title/i).fill("Playwright Trace");
    await form.getByRole("button", { name: "Save", exact: true }).click();

    const saved = page.getByRole("region", { name: /saved examples/i });
    await expect(saved.getByRole("heading", { name: "Playwright Trace" })).toBeVisible();

    await page.reload();
    const savedAfterReload = page.getByRole("region", { name: /saved examples/i });
    await expect(
      savedAfterReload.getByRole("heading", { name: "Playwright Trace" }),
    ).toBeVisible();

    await savedAfterReload
      .getByRole("button", { name: /delete playwright trace/i })
      .click();
    await expect(savedAfterReload.getByText("0 saved")).toBeVisible();
  });
});
