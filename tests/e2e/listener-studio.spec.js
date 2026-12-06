import { test, expect } from "@playwright/test";

const show = { id: "show-001", title: "Test Show", status: "published" };
const episode = {
  id: "episode-001", podcast_id: "show-001", title: "A Test Episode",
  description: "A safe public episode fixture.", show_notes: "Notes",
  status: "published", is_published: true, is_active: true, access_level: "free"
};
const episodeTwo = {
  ...episode, id: "episode-002", title: "Another Test Episode"
};

test("Listener Studio loads free episodes and persists the local library and queue", async ({ page }) => {
  await page.route("https://esm.sh/**", (route) => route.fulfill({
    status: 200,
    contentType: "application/javascript",
    body: `
      const show = ${JSON.stringify(show)};
      const episode = ${JSON.stringify(episode)};
      const episodeTwo = ${JSON.stringify(episodeTwo)};
      function query(table) {
        const data = table === "podcasts" ? [show] : [episode, episodeTwo];
        const result = { select(){ return result; }, eq(){ return result; }, in(){ return result; },
          order(){ return result; }, limit(){ return result; },
          then(resolve, reject){ return Promise.resolve({ data, error: null }).then(resolve, reject); } };
        return result;
      }
      export function createClient() {
        return {
          from(table){ return query(table); },
          functions: { async invoke(){ window.__playbackCalls = (window.__playbackCalls || 0) + 1; if (window.__failPlayback) { window.__failPlayback = false; return { data: null, error: { message: "Simulated playback failure" } }; } return { data: { url: "https://audio.example.test/episode.mp3" }, error: null }; } },
          auth: { async getSession(){ return { data: { session: null } }; },
            onAuthStateChange(){ return { data: { subscription: { unsubscribe(){} } } }; } }
        };
      }
    `
  }));

  await page.goto("/listener-studio.html");
  await expect(page.getByText("A Test Episode")).toBeVisible();
  await expect(page.locator("[data-listener-status]")).toContainText("Loaded 2 free episodes");

  const available = page.locator("[data-listener-available]");
  await available.locator('.cr-listener-episode').filter({ hasText: "A Test Episode" }).getByRole("button", { name: "Save" }).click();
  await expect(page.locator("[data-listener-library]").getByText("A Test Episode")).toBeVisible();

  await page.locator("[data-listener-playlist-name]").fill("Morning Mix");
  await page.locator("[data-listener-playlist-form]").getByRole("button", { name: "Create playlist" }).click();
  await available.getByLabel("Choose a playlist for A Test Episode").selectOption({ label: "Morning Mix" });
  await available.locator(".cr-listener-episode").filter({ hasText: "A Test Episode" }).getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator("[data-listener-playlists]")).toContainText("Morning Mix");
  await expect(page.locator("[data-listener-playlists]")).toContainText("A Test Episode");

  await available.locator(".cr-listener-episode").filter({ hasText: "A Test Episode" }).getByRole("button", { name: "Add to queue" }).click();
  await expect(page.locator("[data-listener-queue]").getByText("A Test Episode")).toBeVisible();
  await available.locator(".cr-listener-episode").filter({ hasText: "Another Test Episode" }).getByRole("button", { name: "Add to queue" }).click();
  const queue = page.locator("[data-listener-queue]");
  await expect(queue).toContainText("Another Test Episode");
  await queue.getByRole("button", { name: "Move A Test Episode later in queue" }).click();
  await expect(queue.locator(".cr-listener-episode").first()).toContainText("Another Test Episode");
  await page.reload();
  await expect(page.locator("[data-listener-queue] .cr-listener-episode").first()).toContainText("Another Test Episode");
  await page.locator("[data-listener-queue] .cr-listener-episode").filter({ hasText: "Another Test Episode" }).getByRole("button", { name: "Remove" }).click();

  await page.route("https://audio.example.test/**", (route) => route.abort());
  await page.reload();
  await expect(page.locator("[data-listener-library]").getByText("A Test Episode")).toBeVisible();
  await expect(page.locator("[data-listener-queue]").getByText("A Test Episode")).toBeVisible();
  await expect(page.locator("[data-listener-playlists]")).toContainText("Morning Mix");
  await expect(page.locator("[data-listener-playlists]")).toContainText("A Test Episode");

  await page.evaluate(() => { window.__failPlayback = true; window.dispatchEvent(new CustomEvent("cr:player-ended")); });
  await expect.poll(() => page.evaluate(() => window.__playbackCalls || 0)).toBe(1);
  await expect(page.locator("[data-listener-queue]")).toContainText("A Test Episode");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("cr:player-ended")));
  await expect.poll(() => page.evaluate(() => window.__playbackCalls || 0)).toBe(2);
  await expect(page.locator("[data-listener-queue]")).toContainText("Your listening queue is empty");
  await expect(page.locator("[data-listener-history]")).toContainText("A Test Episode");

  await available.locator(".cr-listener-episode").filter({ hasText: "A Test Episode" }).getByRole("button", { name: "Add to queue" }).click();
  await page.locator("[data-listener-queue]").getByRole("button", { name: "Remove" }).click();
  await expect(page.locator("[data-listener-queue]")).toContainText("Your listening queue is empty");
});
