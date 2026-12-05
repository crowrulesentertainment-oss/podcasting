import { test, expect } from "@playwright/test";

function mockAuth(page, source) {
  return page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status:200, contentType:"text/javascript", body:source
  }));
}

test("Login preserves a safe destination when moving to signup and after authentication", async ({ page }) => {
  await mockAuth(page, `
    let user=null;
    export function createClient(){return {auth:{
      async getUser(){return {data:{user},error:null};},
      async getSession(){return {data:{session:user?{user}:null}};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async signInWithPassword(){user={id:"member-1",email:"member@example.test"};return {data:{user},error:null};}
    },from(){const q={select(){return q;},eq(){return q;},order(){return q;},limit(){return q;},then(resolve){return Promise.resolve({data:[],error:null}).then(resolve);}};return q;}};}
  `);
  await page.goto("/login.html?next=challenges.html");
  await expect(page.locator('a[href="signup.html?next=challenges.html"]')).toBeVisible();
  await page.getByLabel("Email address").fill("member@example.test");
  await page.getByLabel("Password").fill("CorrectHorseBattery");
  await page.getByRole("button", { name:"Sign in" }).click();
  await page.waitForURL(/challenges\.html/);
  await expect(page.getByRole("heading", { name:"Community Challenges." })).toBeVisible();
});

test("Signup uses the validated destination as the email confirmation redirect", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:null},error:null};},
      async getSession(){return {data:{session:null}};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async signUp(options){window.__signupRedirect=options.options.emailRedirectTo;return {data:{session:null,user:null},error:null};}
    }};}
  `);
  await page.goto("/signup.html?next=guest-lounge.html");
  await page.getByLabel("Email address").fill("new@example.test");
  await page.getByLabel("Create password").fill("A-strong-password-2026");
  await page.getByRole("button", { name:"Create free account" }).click();
  await expect(page.locator("#authMessage")).toContainText("Registration received");
  const redirect = await page.evaluate(() => window.__signupRedirect);
  expect(redirect).toBe("http://127.0.0.1:4173/guest-lounge.html");
});

test("Password recovery submits the new password through Supabase Auth", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:{id:"member-1"}},error:null};},
      async getSession(){return {data:{session:{user:{id:"member-1"}}}};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async updateUser({password}){window.__updatedPassword=password;return {error:null};}
    }};}
  `);
  await page.goto("/reset-password.html");
  await page.getByLabel("New password").fill("New-strong-password-2026");
  await page.getByRole("button", { name:"Update password" }).click();
  await expect(page.locator("#resetMessage")).toContainText("Your password has been updated");
  expect(await page.evaluate(() => window.__updatedPassword)).toBe("New-strong-password-2026");
});


test("Login and signup start OAuth for Discord, Twitch, Google, and Microsoft", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getUser(){return {data:{user:null},error:null};},
      async getSession(){return {data:{session:null},error:null};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};},
      async signInWithOAuth(options){window.__oauthRequest=options;return {data:{url:"https://identity.example.test/authorize"},error:null};}
    }};}
  `);
  for (const path of ["/login.html?next=guest-lounge.html", "/signup.html?next=guest-lounge.html"]) {
    for (const [provider, scopes] of [
      ["discord","identify email"],
      ["twitch","user:read:email"],
      ["google","openid email profile"],
      ["azure","email"]
    ]) {
      await page.goto(path);
      await page.locator(`[data-oauth-provider="${provider}"]`).click();
      const request = await page.evaluate(() => window.__oauthRequest);
      expect(request.provider).toBe(provider);
      expect(request.options.scopes).toBe(scopes);
      const callback = new URL(request.options.redirectTo);
      expect(callback.pathname).toBe("/auth-callback.html");
      expect(callback.searchParams.get("next")).toBe("guest-lounge.html");
    }
  }
});

test("OAuth callback completes the session and rejects an external return URL", async ({ page }) => {
  await mockAuth(page, `
    export function createClient(){return {auth:{
      async getSession(){return {data:{session:{user:{id:"oauth-member"}}},error:null};},
      async getUser(){return {data:{user:{id:"oauth-member"}},error:null};},
      onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}
    }};}
  `);
  await page.goto("/auth-callback.html?next=https%3A%2F%2Fevil.example");
  await page.waitForURL("**/discover.html");
  await expect(page).toHaveURL(/discover\.html/);
});
