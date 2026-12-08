import { test, expect } from "@playwright/test";

const simulator = "/prototypes/phase-3.163-listener-studio-simulation.html";
const validator = "/prototypes/phase-3.164-browser-validation.html";
const serverKey = "crowrules-phase3163-sim-server-v1";
const queueKey = "crowrules-phase3163-sim-queue-v1";

async function openCleanSimulator(page) {
  await page.goto(simulator);
  await page.evaluate(([a,b]) => { localStorage.removeItem(a); localStorage.removeItem(b); }, [serverKey, queueKey]);
  await page.reload();
}
async function createPlaylist(page) {
  await page.locator("#create").click();
  await page.locator('#queue button[data-send="0"]').click();
  await expect(page.locator("#log")).toContainText("Acknowledged");
  await page.reload();
  const playlistId = await page.evaluate(key => Object.keys(JSON.parse(localStorage.getItem(key)).playlists)[0], serverKey);
  await page.locator("#playlist").selectOption(playlistId);
}

test.describe("Phase 3.165 · Listener Studio synthetic browser E2E", () => {
  test("pending create operation survives reload and can be sent", async ({ page }) => {
    await openCleanSimulator(page);
    await page.locator("#create").click();
    await expect(page.locator("#queue .item")).toHaveCount(1);
    await page.reload();
    await expect(page.locator("#queue .item")).toHaveCount(1);
    await expect(page.locator("#queue .item")).toContainText("pending");
    await page.locator('#queue button[data-send="0"]').click();
    await expect(page.locator("#log")).toContainText("Acknowledged");
    await page.reload();
    const playlistId = await page.evaluate(key => Object.keys(JSON.parse(localStorage.getItem(key)).playlists)[0], serverKey);
    await page.locator("#playlist").selectOption(playlistId);
    await expect(page.locator("#queue .item")).toContainText("acknowledged");
  });

  test("account switching blocks a queued operation before transport", async ({ page }) => {
    await openCleanSimulator(page);
    await page.locator("#create").click();
    await page.locator("#account").selectOption("b");
    await page.locator('#queue button[data-send="0"]').click();
    await expect(page.locator("#log")).toContainText("Blocked/failed");
    await expect(page.locator("#queue .item")).toContainText("pending");
    const server = await page.evaluate(key => JSON.parse(localStorage.getItem(key)) || {playlists:{}}, serverKey);
    expect(Object.keys(server.playlists)).toHaveLength(0);
  });

  test("lost response retry reuses the same operation and commits once", async ({ page }) => {
    await openCleanSimulator(page);
    await createPlaylist(page);
    await page.locator("#drop").click();
    await page.locator("#add").click();
    const queuedBefore = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey);
    const operationId = queuedBefore[1].operation.operation_id;
    await page.locator('#queue button[data-send="1"]').click();
    await expect(page.locator("#log")).toContainText("SIMULATED");
    await page.locator("#retry").click();
    await expect(page.locator("#queue .item").nth(1)).toContainText("acknowledged");
    const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), serverKey);
    const queue = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey);
    const playlist = Object.values(state.playlists)[0];
    expect(playlist.revision).toBe(2);
    expect(playlist.episode_ids).toHaveLength(1);
    expect(queue[1].operation.operation_id).toBe(operationId);
  });

  test("stale revision is surfaced for explicit conflict review", async ({ page }) => {
    await openCleanSimulator(page);
    await createPlaylist(page);
    await page.locator("#add").click();
    await page.locator("#external").click();
    await page.locator('#queue button[data-send="1"]').click();
    await expect(page.locator("#conflict")).toContainText("Server revision");
    await page.locator("#discardConflict").click();
    await expect(page.locator("#conflict")).toContainText("No unresolved conflicts");
  });

  test("mobile viewport keeps primary controls visible and usable", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openCleanSimulator(page);
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator("#create")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
    await expect(page.locator("main")).toHaveCSS("max-width", "1120px");
  });
});

test.describe("Phase 3.164 browser capability and cross-tab E2E", () => {
  test("reload marker is retained across a real browser reload", async ({ page }) => {
    await page.goto(validator);
    await page.locator("#reload").click();
    await page.reload();
    await expect(page.locator("#reloadStatus")).toContainText("Passed");
    await expect(page.locator("#checks")).toContainText("Reload persistence");
  });

  test("Web Locks serialize access between two independent tabs", async ({ page, context }) => {
    await page.goto(validator);
    const peer = await context.newPage();
    await peer.goto(validator);
    const firstLock = page.evaluate(async () => {
      await navigator.locks.request("phase-3165-e2e-lock", async () => {
        window.__phase3165Held = true;
        await new Promise(resolve => { window.__phase3165Release = resolve; });
      });
    });
    await expect.poll(() => page.evaluate(() => !!window.__phase3165Held)).toBe(true);
    const secondLock = peer.evaluate(async () => {
      await navigator.locks.request("phase-3165-e2e-lock", async () => {
        window.__phase3165SecondAcquired = true;
      });
    });
    await peer.waitForTimeout(150);
    expect(await peer.evaluate(() => !!window.__phase3165SecondAcquired)).toBe(false);
    await page.evaluate(() => window.__phase3165Release());
    await firstLock;
    await secondLock;
    expect(await peer.evaluate(() => !!window.__phase3165SecondAcquired)).toBe(true);
    await peer.close();
  });

  test("browser capability report exposes expected supported APIs", async ({ page }) => {
    await page.goto(validator);
    await expect(page.locator("#checks")).toContainText("Secure context");
    await expect(page.locator("#checks")).toContainText("IndexedDB");
    await expect(page.locator("#checks")).toContainText("Web Locks");
    await expect(page.locator("#checks")).toContainText("Secure UUID");
  });
});
