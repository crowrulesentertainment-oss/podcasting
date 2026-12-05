import { test, expect } from "@playwright/test";

test("Admin dashboard displays read-only metrics only after server authorization", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200, contentType: "text/javascript",
    body: `
      export function createClient(){
        return {
          auth:{async getUser(){return {data:{user:{id:"admin-1",email:"admin@example.test"}},error:null};}},
          async rpc(name){
            if(name!=="podcasting_admin_stats")return {data:null,error:{message:"Unknown RPC"}};
            return {data:{
              generated_at:"2026-12-05T12:00:00Z",
              overview:{podcasts:12,published_podcasts:8,episodes:42,published_episodes:35,creators:9,listens:1200,completed_listens:800,listening_seconds:360000,follows:70,unique_followers:45,comments:10,approved_comments:8,crowpoints_awarded:250},
              daily:[{day:"2026-12-04",listens:25},{day:"2026-12-05",listens:31}],
              podcasts:[{id:"p1",title:"Admin Test Show",status:"published",plays:99,listeners:40}],
              channels:[{id:"c1",name:"CrowRules Radio",active:true,current_title:"Live Test"}]
            },error:null};
          }
        };
      }
    `
  }));
  await page.goto("/admin.html");
  await expect(page.getByRole("heading", { name: "Admin Control." })).toBeVisible();
  await expect(page.getByText("Server-authorized, read-only administration dashboard.")).toBeVisible();
  await expect(page.getByText("Admin Test Show")).toBeVisible();
  await expect(page.getByText("CrowRules Radio")).toBeVisible();
  await expect(page.getByText("1,200")).toBeVisible();
  await expect(page.getByText(/read-only/i).first()).toBeVisible();
});

test("Admin dashboard does not trust a signed-in session without server authorization", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200, contentType: "text/javascript",
    body: `export function createClient(){return {
      auth:{async getUser(){return {data:{user:{id:"ordinary-user",email:"member@example.test"}},error:null};}},
      async rpc(){return {data:null,error:{message:"not authorized"}};}
    };}`
  }));
  await page.goto("/admin.html");
  await expect(page.locator("[data-admin-status]")).toContainText("Administrator access was not granted");
  await expect(page.locator("[data-admin-content]")).toBeEmpty();
});
