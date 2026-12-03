import { test, expect } from "@playwright/test";

const user = { id: "e2e-creator-001", email: "creator@example.test" };
const show = {
  id: "show-001", title: "Test Show", slug: "test-show", category: "Culture",
  description: "A fixture show.", status: "active", created_at: "2026-01-01T12:00:00Z",
  updated_at: "2026-01-02T12:00:00Z"
};
const episode = {
  id: "episode-001", podcast_id: "show-001", title: "Episode One", slug: "episode-one",
  description: "Original description", show_notes: "Original notes", transcript: "Original transcript",
  tags: ["fixture"], chapters: [], status: "draft", production_stage: "draft",
  access_level: "free", created_at: "2026-01-01T12:00:00Z", updated_at: "2026-01-02T12:00:00Z"
};

async function openStudio(page, { authenticated = true } = {}) {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(authenticated ? user : null)};
      const memberships = [{ podcast_id: "show-001", role: "owner", can_manage: true }];
      const show = ${JSON.stringify(show)};
      const episode = ${JSON.stringify(episode)};
      function query(table) {
        const q = {
          select() { return q; }, eq() { return q; }, in() { return q; },
          order() { return q; }, limit() { return q; },
          then(resolve, reject) {
            const rows = table === "podcast_creators" ? memberships :
              table === "podcasts" ? [show] :
              table === "podcast_episodes" ? [episode] : [];
            return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
          }
        };
        return q;
      }
      export function createClient() {
        return {
          auth: { getUser: async () => ({ data: { user }, error: null }) },
          from: (table) => query(table)
        };
      }
    `
  }));
  await page.goto("/creator-studio.html");
}

test("signed-out visitor sees sign-in prompt, not creator records", async ({ page }) => {
  await openStudio(page, { authenticated: false });
  await expect(page.locator("[data-creator-signin]")).toBeVisible();
  await expect(page.locator("[data-creator-workspace]")).toBeHidden();
  await expect(page.locator("[data-creator-signin]").getByRole("link", { name: "Sign in" })).toHaveAttribute("href", /login\.html/);
});

test("creator opens editor, sees live preview, saves and restores local draft", async ({ page }) => {
  await openStudio(page);
  await expect(page.getByText("Workspace loaded: 1 show(s), 1 episode(s), 1 unpublished episode(s).")).toBeVisible();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  const title = page.getByLabel("Episode title");
  await title.fill("A better episode title");
  await expect(page.locator(".cr-draft-preview h3")).toHaveText("A better episode title");
  await page.getByLabel("Episode description").fill("A refreshed description");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText(/Local draft saved in this browser/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("A better episode title");
  await expect(page.getByLabel("Episode description")).toHaveValue("A refreshed description");
});

test("editor rejects blank titles and malformed chapter JSON", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await page.getByLabel("Episode title").fill("   ");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText("Episode title is required.")).toBeVisible();
  await page.getByLabel("Episode title").fill("Valid title");
  await page.getByLabel("Chapters (JSON array)").fill("{broken");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await expect(page.getByText(/Chapters must be valid JSON/)).toBeVisible();
});

test("discard removes only the local recovery copy and resets editor values", async ({ page }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await page.getByLabel("Episode title").fill("Temporary edit");
  await page.getByRole("button", { name: "Save local draft" }).click();
  await page.getByRole("button", { name: "Discard local draft" }).click();
  await expect(page.getByText(/Local draft discarded/)).toBeVisible();
  await expect(page.getByLabel("Episode title")).toHaveValue("Episode One");
  await page.reload();
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.getByLabel("Episode title")).toHaveValue("Episode One");
});

test("editor status is announced and layout remains usable on mobile viewport", async ({ page, isMobile }) => {
  await openStudio(page);
  await page.getByRole("button", { name: "Edit local draft" }).click();
  await expect(page.locator(".cr-draft-editor__validation")).toHaveAttribute("aria-live", "polite");
  await expect(page.locator(".cr-draft-editor__validation")).toHaveAttribute("aria-atomic", "true");
  if (isMobile) {
    await expect(page.getByLabel("Episode title")).toBeVisible();
    await expect(page.getByRole("button", { name: "Save local draft" })).toBeVisible();
  }
});
