import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const readiness = "/prototypes/phase-3.167-device-a11y-readiness.html";

test("device readiness page exposes labelled session fields and checklist groups", async ({ page, browserName }) => {
  await page.goto(readiness);
  await expect(page).toHaveTitle(/Device and Assistive Technology Readiness/);
  await expect(page.getByRole("heading", { name: "Real-device & assistive-technology readiness" })).toBeVisible();
  await expect(page.getByLabel("Device / model")).toBeVisible();
  await expect(page.getByLabel("Assistive technology")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Android phone / tablet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "iPhone / iPad" })).toBeVisible();
  expect(["chromium", "firefox", "webkit"]).toContain(browserName);
});

test("checklist progress reflects tester selections", async ({ page }) => {
  await page.goto(readiness);
  await expect(page.locator("#progress")).toContainText("0 of 23");
  await page.locator("[data-check]").first().check();
  await expect(page.locator("#progress")).toContainText("1 of 23");
});

test("test report downloads structured session and checklist data", async ({ page }) => {
  await page.goto(readiness);
  await page.getByLabel("Device / model").fill("Synthetic test device");
  await page.getByLabel("Assistive technology").selectOption("TalkBack");
  await page.locator("[data-check]").first().check();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download test report (JSON)" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("crowrules-phase-3.167-device-a11y-report.json");
});

test("readiness page has no axe WCAG 2.1 A/AA violations", async ({ page }) => {
  await page.goto(readiness);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations.map(v => ({ id: v.id, impact: v.impact, targets: v.nodes.map(n => n.target) }))).toEqual([]);
});

test("readiness page clearly states that manual checks are not independently verified", async ({ page }) => {
  await page.goto(readiness);
  await expect(page.getByText(/checking a box records that a tester marked a step complete/i)).toBeVisible();
  await expect(page.getByText(/does not authorize production deployment/i)).toBeVisible();
});
