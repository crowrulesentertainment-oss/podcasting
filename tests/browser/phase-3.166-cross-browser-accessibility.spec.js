import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const simulator = "/prototypes/phase-3.163-listener-studio-simulation.html";
const validator = "/prototypes/phase-3.164-browser-validation.html";

test("prototype pages load and expose core controls across browser engines", async ({ page, browserName }) => {
  await page.goto(simulator);
  await expect(page).toHaveTitle(/Listener Studio Simulation/);
  await expect(page.getByRole("heading", { name: "Listener Studio integration simulation" })).toBeVisible();
  await expect(page.getByLabel("Synthetic signed-in account")).toBeVisible();
  await expect(page.getByRole("button", { name: "Create private playlist" })).toBeVisible();
  await page.getByRole("button", { name: "Create private playlist" }).click();
  await expect(page.locator("#queue .item")).toHaveCount(1);
  await expect(page.locator("#log")).toHaveAttribute("aria-live", "polite");
  await page.goto(validator);
  await expect(page.getByRole("heading", { name: "Listener Studio browser validation" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Download validation report" })).toBeVisible();
  expect(["chromium", "firefox", "webkit"]).toContain(browserName);
});

test("keyboard navigation reaches primary actions and focus is visible", async ({ page }) => {
  await page.goto(simulator);
  await page.keyboard.press("Tab");
  const first = page.locator(":focus");
  await expect(first).toBeVisible();
  const outline = await first.evaluate(el => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Tab");
  await expect(page.locator(":focus")).toBeVisible();
});

test("simulator has no WCAG 2.1 A/AA axe violations", async ({ page }) => {
  await page.goto(simulator);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations.map(v => ({ id: v.id, impact: v.impact, description: v.help, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
});

test("browser validation page has no WCAG 2.1 A/AA axe violations", async ({ page }) => {
  await page.goto(validator);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations.map(v => ({ id: v.id, impact: v.impact, description: v.help, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
});

test("live status regions exist for simulation events and browser validation feedback", async ({ page }) => {
  await page.goto(simulator);
  await expect(page.getByRole("log")).toHaveAttribute("aria-live", "polite");
  await page.goto(validator);
  await expect(page.locator("#reloadStatus")).toHaveAttribute("role", "status");
  await expect(page.locator("#peerStatus")).toHaveAttribute("aria-live", "polite");
  await expect(page.getByRole("log")).toHaveAttribute("aria-live", "polite");
});
