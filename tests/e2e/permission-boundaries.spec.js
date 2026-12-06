import { test, expect } from "@playwright/test";

async function mockSignedOutSupabase(page) {
  await page.route("https://esm.sh/**", route => route.fulfill({
    status: 200,
    contentType: "text/javascript",
    body: `
      const circle = { id:"public-circle-1", name:"Public Storytellers", description:"A public community space.", category:"Storytelling", is_public:true, is_featured:true, community_rules:"Be respectful.", branch_key:"podcasting" };
      const challenge = { id:"public-challenge-1", title:"Listen Together", description:"Discover independent voices.", category:"weekly", icon:"✦", metric_key:"unique_shows", goal:3, reward_points:10, starts_at:null, ends_at:null };
      function query(table) {
        const q = {
          select(){return q;}, eq(){return q;}, in(){return q;}, is(){return q;},
          order(){return q;}, limit(){return q;},
          maybeSingle(){return Promise.resolve({data:null,error:null});},
          then(resolve,reject) {
            const data = table === "podcast_community_circles" ? [circle] :
              table === "podcast_challenges" ? [challenge] : [];
            return Promise.resolve({data,error:null}).then(resolve,reject);
          }
        };
        return q;
      }
      export function createClient() {
        return {
          auth: {
            async getUser(){return {data:{user:null},error:null};},
            async getSession(){return {data:{session:null},error:null};},
            onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}
          },
          from: query,
          rpc: async()=>({data:null,error:{message:"not authorized"}})
        };
      }
    `
  }));
}

test("signed-out community visitors can browse public circles but cannot join or post", async ({ page }) => {
  await mockSignedOutSupabase(page);
  await page.goto("/community.html");
  await expect(page.getByRole("heading", {name:"Public Storytellers"})).toBeVisible();
  await expect(page.getByRole("link", {name:"Sign in to join"})).toHaveAttribute("href", "login.html?next=community.html");
  await expect(page.locator(".cr-community-post-form")).toHaveCount(0);
  await expect(page.locator("[data-community-signin]")).toBeVisible();
});

test("signed-out challenge visitors can browse but cannot join or refresh progress", async ({ page }) => {
  await mockSignedOutSupabase(page);
  await page.goto("/challenges.html");
  await expect(page.getByText("Listen Together")).toBeVisible();
  await expect(page.locator("[data-challenge-signin]")).toBeVisible();
  await expect(page.locator("[data-challenge-list] [data-challenge-join]")).toBeDisabled();
  await expect(page.locator("[data-challenge-refresh]")).toBeHidden();
});

test("signed-out visitors cannot see private guest or creator workspaces", async ({ page }) => {
  await mockSignedOutSupabase(page);
  await page.goto("/guest-lounge.html");
  await expect(page.locator("[data-guest-app]")).toBeHidden();
  await expect(page.locator("[data-guest-signed-out]")).toBeVisible();

  await page.goto("/creator-studio.html");
  await expect(page.locator("[data-creator-signin]")).toBeVisible();
  await expect(page.locator("[data-creator-workspace]")).toBeHidden();
});
