import { test, expect } from "@playwright/test";

function mockAuth(page, source) {
  return page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200, contentType: "text/javascript", body: source
  }));
}

test("new account with an immediately active Supabase session reaches its safe destination", async ({ page }) => {
  await mockAuth(page, `
    const readUser=()=>{try{return JSON.parse(localStorage.getItem("cr-test-user")||"null");}catch{return null;}};
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:readUser()},error:null};},
      async getSession(){const user=readUser();return {data:{session:user?{user}:null},error:null};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async signUp({email}){const user={id:"new-member",email};localStorage.setItem("cr-test-user",JSON.stringify(user));return {data:{user,session:{user}},error:null};}
    }};}
  `);
  await page.goto("/signup.html?next=discover.html");
  await page.getByLabel("Email address").fill("new-member@example.test");
  await page.getByLabel("Create password").fill("Strong-password-2026");
  await page.getByRole("button", {name:"Create free account"}).click();
  await page.waitForURL(/discover\.html/);
  if ((page.viewportSize()?.width || 1280) <= 720) await page.locator(".cr-nav-toggle").click();
  await expect(page.locator("[data-action=sign-out]")).toBeVisible();
});

test("sign-out invalidates the browser session and restores signed-out navigation", async ({ page }) => {
  await mockAuth(page, `
    let listener=null;
    const readUser=()=>{try{return JSON.parse(localStorage.getItem("cr-test-user")||"null");}catch{return null;}};
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:readUser()},error:null};},
      async getSession(){const user=readUser();return {data:{session:user?{user}:null},error:null};},
      onAuthStateChange(callback){listener=callback;return {data:{subscription:{unsubscribe(){}}}};},
      async signOut(){localStorage.removeItem("cr-test-user");sessionStorage.setItem("cr-test-signed-out","1");listener?.("SIGNED_OUT",null);return {error:null};}
    }};}
  `);
  await page.addInitScript(() => { if (!sessionStorage.getItem("cr-test-signed-out")) localStorage.setItem("cr-test-user", JSON.stringify({id:"member-a",email:"member-a@example.test"})); });
  await page.goto("/discover.html");
  const signOut=page.locator("[data-action=sign-out]");
  const navToggle=page.locator(".cr-nav-toggle");
  if(await navToggle.isVisible()) await navToggle.click();
  await expect(signOut).toBeVisible();
  await signOut.click();
  await page.waitForURL(/discover\.html/);
  if ((page.viewportSize()?.width || 1280) <= 720) await navToggle.click();
  await expect(page.locator('.cr-nav-links a[data-auth="signed-out"][href^="login.html"]')).toBeVisible();
  await expect(page.locator("[data-action=sign-out]")).toBeHidden();
});

test("an absent or expired browser session cannot reveal Creator Studio workspace", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:null},error:null};},
      async getSession(){return {data:{session:null},error:null};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}
    }};}
  `);
  await page.goto("/creator-studio.html");
  await expect(page.locator("[data-creator-signin]")).toBeVisible();
  await expect(page.locator("[data-creator-workspace]")).toBeHidden();
});

test("password recovery errors remain visible and do not report a false success", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:null},error:null};},
      async getSession(){return {data:{session:null},error:null};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async resetPasswordForEmail(){return {error:{message:"Recovery temporarily unavailable"}};}
    }};}
  `);
  await page.goto("/login.html");
  await page.getByLabel("Email address").fill("member@example.test");
  await page.getByRole("button", {name:"Forgot password?"}).click();
  await expect(page.locator("#authMessage")).toContainText("Recovery temporarily unavailable");
  await expect(page.locator("#authMessage")).not.toContainText("password reset message has been sent");
});
