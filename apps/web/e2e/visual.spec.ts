import { expect, test, type Page } from "@playwright/test";

async function stabilize(page: Page) {
  await page.addStyleTag({
    content: `*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }`,
  });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
}

test("visual regression: landing page", async ({ page }) => {
  await page.goto("/");
  await stabilize(page);
  await expect(page).toHaveScreenshot("landing.png", {
    fullPage: false,
    maxDiffPixelRatio: 0.02,
  });
});

test("visual regression: sign-in page", async ({ page }) => {
  await page.goto("/sign-in");
  await stabilize(page);
  await expect(page).toHaveScreenshot("sign-in.png", {
    fullPage: false,
    maxDiffPixelRatio: 0.02,
  });
});
