import { test, expect } from "@playwright/test";

const sharedPages = [
  "/index.html", "/discover.html", "/listener-studio.html",
  "/creator-studio.html", "/guest-lounge.html", "/community.html",
  "/challenges.html", "/rankings.html", "/universe.html"
];

async function mockSupabaseModule(page) {
  await page.route("https://esm.sh/**", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      export function createClient() {
        return {
          auth: {
            async getSession(){ return { data: { session: null }, error: null }; },
            onAuthStateChange(){ return { data: { subscription: { unsubscribe(){} } } }; },
            async signOut(){ return { error: null }; }
          },
          from(){ const q={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit(){return q;},then(resolve){return Promise.resolve({data:[],error:null}).then(resolve);}};return q; },
          functions: { async invoke(){ return { data: { url: "https://audio.example.test/episode.mp3" }, error: null }; } }
        };
      }
    `
  }));
}

test("all primary platform destinations receive the shared navigation and player", async ({ page }) => {
  await mockSupabaseModule(page);
  for (const destination of sharedPages) {
    await page.goto(destination);
    if ((page.viewportSize()?.width || 1280) <= 720) await page.locator(".cr-nav-toggle").click();
    await expect(page.locator("[data-site-header] nav[aria-label='Main navigation']")).toBeVisible();
    await expect(page.locator("[data-audio-dock]")).toBeAttached();
    await expect(page.locator("[data-audio-dock]")).toBeHidden();
    await expect(page.locator("[data-site-footer] a[href='universe.html']")).toBeVisible();
    await expect(page.locator(".cr-nav-links a[aria-current='page']")).toHaveAttribute("href", destination.replace(/^\//, ""));
  }
});

test("shared player accepts an authorized playback event and exposes working controls", async ({ page }) => {
  await mockSupabaseModule(page);
  await page.addInitScript(() => {
    Object.defineProperty(HTMLMediaElement.prototype, "paused", {
      configurable: true, get(){ return this.__testPaused !== false; }
    });
    Object.defineProperty(HTMLMediaElement.prototype, "duration", {
      configurable: true, get(){ return 120; }
    });
    Object.defineProperty(HTMLMediaElement.prototype, "currentTime", {
      configurable: true,
      get(){ return this.__testTime || 0; },
      set(value){ this.__testTime = Number(value); this.dispatchEvent(new Event("timeupdate")); }
    });
    HTMLMediaElement.prototype.play = function(){
      this.__testPaused = false; this.dispatchEvent(new Event("play")); return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = function(){
      this.__testPaused = true; this.dispatchEvent(new Event("pause"));
    };
    HTMLMediaElement.prototype.load = function(){};
  });
  await page.goto("/discover.html");
  await page.waitForLoadState("networkidle");
  const dock = page.locator("[data-audio-dock]");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("cr:play-public-episode", {
    detail: { url: "https://audio.example.test/episode.mp3", title: "Shared Player Test Episode" }
  })));
  await expect(dock).toBeVisible();
  await expect(dock.locator("[data-player-title]")).toHaveText("Shared Player Test Episode");
  await expect(dock.getByRole("button", { name: "Pause episode" })).toBeVisible();
  await dock.getByRole("button", { name: "Pause episode" }).click();
  await expect(dock.getByRole("button", { name: "Play episode" })).toBeVisible();
  await dock.getByRole("button", { name: "Play episode" }).click();
  await expect(dock.getByRole("button", { name: "Pause episode" })).toBeVisible();
  await dock.locator("[data-player-seek]").evaluate(input => { input.value = "50"; input.dispatchEvent(new Event("input", { bubbles: true })); });
  await expect.poll(() => dock.locator("audio").evaluate(audio => audio.currentTime)).toBe(60);
  await dock.getByRole("button", { name: "Back 15 seconds" }).click();
  await expect.poll(() => dock.locator("audio").evaluate(audio => audio.currentTime)).toBe(45);
  await dock.getByRole("button", { name: "Forward 30 seconds" }).click();
  await expect.poll(() => dock.locator("audio").evaluate(audio => audio.currentTime)).toBe(75);
  await dock.getByRole("button", { name: "Close" }).click();
  await expect(dock).toBeHidden();
});

test("directory links resolve to existing platform pages", async ({ page }) => {
  await mockSupabaseModule(page);
  await page.goto("/universe.html");
  const destinations = await page.locator("main a[href$='.html']").evaluateAll(links =>
    [...new Set(links.map(link => link.getAttribute("href")))]
  );
  expect(destinations).toContain("discover.html");
  expect(destinations).toContain("listener-studio.html");
  expect(destinations).toContain("creator-studio.html");
  expect(destinations).toContain("guest-lounge.html");
  expect(destinations).toContain("community.html");
  expect(destinations).toContain("challenges.html");
  expect(destinations).toContain("rankings.html");
  for (const destination of destinations) {
    const response = await page.request.get("/" + destination);
    expect(response.ok(), destination + " should resolve").toBeTruthy();
  }
});
