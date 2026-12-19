import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createWorkspace, signUp } from "./helpers";
import { closeDb } from "./db";

test.afterAll(async () => {
  await closeDb();
});

async function expectNoAxeViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  if (results.violations.length > 0) {
    console.error(
      `[axe:${label}]`,
      JSON.stringify(
        results.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodes: violation.nodes.slice(0, 5).map((node) => node.target),
        })),
        null,
        2,
      ),
    );
  }
  expect(results.violations, `axe violations on ${label}`).toEqual([]);
}

test("accessibility: public pages have no WCAG A/AA violations", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expectNoAxeViolations(page, "landing");

  await page.goto("/sign-in");
  await expectNoAxeViolations(page, "sign-in");

  await page.goto("/sign-up");
  await expectNoAxeViolations(page, "sign-up");

  await page.goto("/guest/new");
  await expectNoAxeViolations(page, "guest-new");
});

test("accessibility: signed-in dashboard, workspace and settings pages", async ({ page }) => {
  await signUp(page, "A11y Tester", "a11y");
  await expectNoAxeViolations(page, "dashboard");

  await createWorkspace(page, "Accessible Studio");
  await expectNoAxeViolations(page, "workspace");

  await page.goto("/settings");
  await expectNoAxeViolations(page, "settings");
});
