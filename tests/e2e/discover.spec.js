import { test, expect } from "@playwright/test";

const shows = [
  { id:"show-1", title:"Pacific Stories", category:"Culture", description:"Stories from the coast.", author_name:"Host One", artwork_url:null, status:"published", is_featured:true },
  { id:"show-2", title:"Tech Tomorrow", category:"Technology", description:"Ideas about the future.", author_name:"Host Two", artwork_url:null, status:"published", is_featured:false }
];
const episodes = [
  { id:"episode-1", podcast_id:"show-1", title:"The Harbor History", description:"A local history conversation.", show_notes:"History notes", status:"published", is_published:true, is_active:true, access_level:"free", published_at:"2026-12-01T00:00:00Z", duration_seconds:1800 },
  { id:"episode-2", podcast_id:"show-2", title:"Building Tomorrow", description:"A technology conversation.", show_notes:"Future notes", status:"published", is_published:true, is_active:true, access_level:"free", published_at:"2026-12-02T00:00:00Z", duration_seconds:2400, video_url:"https://www.youtube.com/watch?v=dQw4w9WgXcQ" }
];

test("Discover filters episodes by show, category and search", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status:200, contentType:"text/javascript",
    body:`
      const shows=${JSON.stringify(shows)};
      const episodes=${JSON.stringify(episodes)};
      function query(table){
        const q={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit(){return q;},
          then(resolve,reject){return Promise.resolve({data:table==="podcasts"?shows:episodes,error:null}).then(resolve,reject);}};
        return q;
      }
      export function createClient(){return {
        auth:{async getSession(){return {data:{session:null}};},onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}},
        from:query,functions:{async invoke(){return {data:null,error:{message:"not used"}};}}
      };}
    `
  }));
  await page.goto("/discover.html");
  await expect(page.getByText("Showing 2 published shows and 2 free episodes.")).toBeVisible();
  await expect(page.getByText("The Harbor History")).toBeVisible();
  await expect(page.getByText("Building Tomorrow")).toBeVisible();

  await page.getByRole("link", { name:"Explore episodes" }).first().click();
  await expect(page.locator("[data-catalog-episodes]")).toContainText("The Harbor History");
  await expect(page.locator("[data-catalog-episodes]")).not.toContainText("Building Tomorrow");
  await expect(page.locator("[data-catalog-filter-status]")).toContainText("Pacific Stories");

  await page.getByRole("button", { name:"Clear filters" }).click();
  await page.locator("[data-catalog-category]").selectOption("Technology");
  await expect(page.locator("[data-catalog-episodes]")).toContainText("Building Tomorrow");
  await expect(page.locator("[data-catalog-episodes]")).not.toContainText("The Harbor History");

  await page.locator("[data-catalog-category]").selectOption("");
  await page.locator("[data-catalog-search]").fill("History");
  await expect(page.locator("[data-catalog-episodes]")).toContainText("The Harbor History");
  await expect(page.locator("[data-catalog-episodes]")).not.toContainText("Building Tomorrow");
});

test("Discover pulls YouTube video metadata from Supabase and launches the shared video player", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status:200, contentType:"text/javascript",
    body:`
      const shows=${JSON.stringify(shows)};
      const episodes=${JSON.stringify(episodes)};
      function query(table){
        const q={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit(){return q;},
          then(resolve,reject){return Promise.resolve({data:table==="podcasts"?shows:episodes,error:null}).then(resolve,reject);}};
        return q;
      }
      export function createClient(){return {
        auth:{async getSession(){return {data:{session:null}};},onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}},
        from:query,functions:{async invoke(){return {data:null,error:{message:"not used"}};}}
      };}
    `
  }));
  await page.goto("/discover.html");
  await expect(page.getByText("Showing 2 published shows and 2 free episodes.")).toBeVisible();
  const episode = page.locator("[data-catalog-episodes] article").filter({ hasText:"Building Tomorrow" });
  await expect(episode.getByRole("button", { name:"Watch" })).toBeVisible();
  await episode.getByRole("button", { name:"Watch" }).click();
  await expect(page.locator("[data-media-dock]")).toBeVisible();
  await expect(page.locator("[data-player-title]")).toHaveText("Building Tomorrow");
  await expect(page.locator("[data-player-embed]")).toHaveAttribute("src", "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&playsinline=1&rel=0");
});
