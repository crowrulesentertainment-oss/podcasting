import { test, expect } from "@playwright/test";

test.describe("sitewide navigation and media dock", () => {
  test("shared navigation and player mount on public information pages", async ({ page }) => {
    await page.goto("/about.html");
    await expect(page.locator("[data-site-header] .cr-nav-links")).toBeVisible();
    await expect(page.locator('.cr-nav-links a[href="discover.html#episodes"]')).toHaveText("Watch & listen");
    await expect(page.locator('.cr-nav-links a[aria-current="page"]')).toHaveAttribute("href", "about.html");
    await expect(page.locator("[data-media-dock]")).toHaveCount(1);
    await expect(page.locator("[data-media-dock]")).toBeHidden();
  });

  test("audio event opens the shared player and exposes queue, speed and volume", async ({ page }) => {
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
      HTMLMediaElement.prototype.pause = function () {};
    });
    await page.goto("/about.html");
    await expect.poll(() => page.evaluate(() => typeof window.CrowRulesMediaPlayer)).toBe("object");
    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("cr:play-public-episode", {
        detail: { title: "Test audio episode", url: "https://media.example.test/episode.mp3" }
      }));
      window.CrowRulesMediaPlayer.addToQueue([
        { title: "Next episode", url: "https://media.example.test/next.mp3" }
      ]);
    });
    await expect(page.locator("[data-media-dock]")).toBeVisible();
    await expect(page.locator("[data-player-title]")).toHaveText("Test audio episode");
    await expect(page.locator("[data-media-kind]")).toHaveText("NOW LISTENING");
    await expect(page.locator("[data-player-speed] option")).toHaveCount(6);
    await expect(page.locator("[data-player-volume]")).toBeVisible();
    await expect(page.locator("[data-player-queue-count]")).toHaveText("1");
    await page.locator("[data-player-queue-toggle]").click();
    await expect(page.locator("[data-player-queue]")).toBeVisible();
    await expect(page.locator("[data-player-queue]")).toContainText("Next episode");
  });

  test("video event switches the shared dock into video mode", async ({ page }) => {
    await page.addInitScript(() => {
      HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
      HTMLMediaElement.prototype.pause = function () {};
    });
    await page.goto("/about.html");
    await expect.poll(() => page.evaluate(() => typeof window.CrowRulesMediaPlayer)).toBe("object");
    await page.evaluate(() => window.CrowRulesMediaPlayer.playVideo({
      title: "Test video feature",
      url: "https://media.example.test/trailer.mp4",
      poster: "https://media.example.test/poster.jpg"
    }));
    await expect(page.locator("[data-media-dock]")).toBeVisible();
    await expect(page.locator("[data-player-title]")).toHaveText("Test video feature");
    await expect(page.locator("[data-media-kind]")).toHaveText("NOW WATCHING");
    await expect(page.locator("[data-player-video-wrap]")).toBeVisible();
    await expect(page.locator("[data-player-video]")).toHaveAttribute("src", /trailer\.mp4/);
  });

  test("mobile navigation opens and closes accessibly", async ({ page }) => {
    await page.goto("/about.html");
    test.skip(await page.evaluate(() => window.innerWidth > 720), "Mobile viewport only");
    const toggle = page.locator(".cr-nav-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("#crMainNav")).toHaveClass(/is-open/);
    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
  });
});

test("YouTube video URLs from episode records use the privacy-enhanced embed player", async ({ page }) => {
  await page.goto("/about.html");
  await expect.poll(() => page.evaluate(() => typeof window.CrowRulesMediaPlayer)).toBe("object");
  await page.evaluate(() => window.CrowRulesMediaPlayer.playVideo({
    title: "CrowRules catalog video",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
  }));
  await expect(page.locator("[data-media-dock]")).toBeVisible();
  await expect(page.locator("[data-player-embed]")).toBeVisible();
  await expect(page.locator("[data-player-embed]")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0");
  await expect(page.locator("[data-player-video]")).toBeHidden();
  await expect(page.locator("[data-player-play]")).toBeHidden();
});
