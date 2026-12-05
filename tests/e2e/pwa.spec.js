import { test, expect } from "@playwright/test";

test("CrowRules PWA manifest, install surface and privacy-safe offline fallback are available", async ({page,request})=>{
 await page.route("https://esm.sh/**", route => route.fulfill({
  status:200,contentType:"text/javascript",
  body:`export function createClient(){return {
   auth:{async getSession(){return {data:{session:null},error:null};},onAuthStateChange(){return {data:{subscription:{unsubscribe(){}}}};}},
   from(){const q={select(){return q;},eq(){return q;},order(){return q;},limit(){return q;},then(resolve,reject){return Promise.resolve({data:[],error:null}).then(resolve,reject);}};return q;}
  };}`
 }));
 await page.goto("/discover.html");
 await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href","manifest.webmanifest");
 const installButton=page.locator("[data-pwa-install]");
 await expect(installButton).toBeHidden();

 const manifestResponse=await request.get("/manifest.webmanifest");
 expect(manifestResponse.ok()).toBeTruthy();
 const manifest=await manifestResponse.json();
 expect(manifest.name).toBe("CrowRules Podcasting");
 expect(manifest.start_url).toBe("./discover.html");
 expect(manifest.icons[0].src).toBe("assets/icons/crowrules-podcast.svg");

 const iconResponse=await request.get("/assets/icons/crowrules-podcast.svg");
 expect(iconResponse.ok()).toBeTruthy();
 const workerResponse=await request.get("/service-worker.js");
 expect(workerResponse.ok()).toBeTruthy();
 const worker=await workerResponse.text();
 expect(worker).toContain('request.headers.has("authorization")');
 expect(worker).toContain('/rest/v1/');
 expect(worker).toContain('/functions/v1/');
 expect(worker).toContain('caches.match(OFFLINE_URL)');
 expect(worker).not.toContain('guest-lounge.html');
 expect(worker).not.toContain('creator-studio.html');
 expect(worker).not.toContain('admin.html');

 const offlineResponse=await request.get("/offline.html");
 expect(offlineResponse.ok()).toBeTruthy();
 const offlineHtml=await offlineResponse.text();
 expect(offlineHtml).toContain("offline.");
 expect(offlineHtml).toContain("Connection paused");
 for (const path of ["/creator-studio.html","/guest-lounge.html","/admin.html","/team-invitation.html"]) {
  const response = await request.get(path);
  expect(response.ok()).toBeTruthy();
  expect(await response.text()).toMatch(/<meta name="robots" content="noindex,nofollow">/);
 }
});
