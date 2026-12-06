import { test, expect } from "@playwright/test";

test("audio continues without replacing the media element during same-document navigation", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = function () { this.__playing = true; return Promise.resolve(); };
    HTMLMediaElement.prototype.pause = function () { this.__playing = false; };
  });
  await page.goto("/about.html");
  await expect.poll(() => page.evaluate(() => typeof window.CrowRulesMediaPlayer)).toBe("object");
  await page.evaluate(() => window.CrowRulesMediaPlayer.playAudio({
    title: "Continuous playback test",
    url: "https://media.example.test/continuous.mp3"
  }));
  const original = await page.locator("[data-media-dock]").evaluate(node => {
    window.__crOriginalDock = node;
    return node.isConnected;
  });
  expect(original).toBe(true);
  await page.locator('.cr-nav-links a[href="discover.html"]').click();
  await expect(page).toHaveURL(/discover\.html$/);
  await expect(page.locator("[data-player-title]")).toHaveText("Continuous playback test");
  const preserved = await page.locator("[data-media-dock]").evaluate(node => ({
    sameNode: node === window.__crOriginalDock,
    connected: node.isConnected,
    playing: node.querySelector("[data-player-audio]").__playing
  }));
  expect(preserved).toEqual({ sameNode: true, connected: true, playing: true });
  await page.goBack();
  await expect(page).toHaveURL(/about\.html$/);
  await expect(page.locator("[data-player-title]")).toHaveText("Continuous playback test");
  expect(await page.locator("[data-media-dock]").evaluate(node => node === window.__crOriginalDock)).toBe(true);
});
