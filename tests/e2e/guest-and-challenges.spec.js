import { test, expect } from "@playwright/test";

const user = { id: "guest-e2e-001", email: "guest@example.test" };

test("Guest Lounge loads private invitations, rooms and host messages; guest actions stay scoped", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200, contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(user)};
      const state = {
        podcast_guest_profiles: [],
        podcast_guest_applications: [],
        podcast_guest_collaborations: [{ id:"collab-1", podcast_id:"show-1", guest_user_id:user.id, title:"A Conversation", invitation_message:"We would love to have you.", proposed_at:"2026-12-20T18:00:00Z", timezone:"America/Los_Angeles", status:"invited", guest_instructions:"Bring your story.", created_at:"2026-12-01T00:00:00Z" }],
        podcast_guest_recording_rooms: [{ id:"room-1", collaboration_id:"collab-1", guest_user_id:user.id, episode_outline:"Community stories", guest_questions:["What inspired you?"], recording_status:"scheduled", guest_ready:false, created_at:"2026-12-01T00:00:00Z" }],
        podcast_guest_threads: [{ id:"thread-1", guest_user_id:user.id, status:"open", created_at:"2026-12-01T00:00:00Z", updated_at:"2026-12-01T00:00:00Z" }],
        podcast_guest_messages: [{ id:"msg-1", thread_id:"thread-1", sender_id:"host-1", body:"Welcome to the show.", created_at:"2026-12-01T00:00:00Z" }]
      };
      function query(table) {
        let filters = [], operation = "select", payload = null;
        const q = {
          select(){ return q; },
          eq(k,v){ filters.push([k,v]); return q; },
          in(k,values){ filters.push([k,values]); return q; },
          order(){ return q; }, limit(){ return q; },
          update(value){ operation="update"; payload=value; return q; },
          insert(value){ operation="insert"; payload=value; return q; },
          maybeSingle(){
            const rows = run();
            return Promise.resolve({ data: rows[0] || null, error:null });
          },
          then(resolve,reject){ return Promise.resolve({ data:run(), error:null }).then(resolve,reject); }
        };
        function run(){
          const rows = state[table] || [];
          const matches = row => filters.every(([k,v]) => Array.isArray(v) ? v.includes(row[k]) : row[k] === v);
          if(operation==="insert"){
            const values = Array.isArray(payload) ? payload : [payload];
            values.forEach((v,i)=>rows.push({ id:table+"-"+(rows.length+i+1), created_at:new Date().toISOString(), ...v }));
            return values;
          }
          if(operation==="update"){
            const found = rows.filter(matches);
            found.forEach(row=>Object.assign(row,payload));
            return found;
          }
          return rows.filter(matches);
        }
        return q;
      }
      export function createClient(){
        return { auth:{ async getUser(){return {data:{user},error:null};} },
          from:query, functions:{invoke:async()=>({data:null,error:null})},
          rpc:async()=>({data:null,error:null}) };
      }
    `
  }));
  await page.goto("/guest-lounge.html");
  await expect(page.getByRole("heading", { name: "Guest Lounge." })).toBeVisible();
  await expect(page.getByRole("heading", { name:"A Conversation" }).first()).toBeVisible();
  await expect(page.getByText("Welcome to the show.")).toBeVisible();

  await page.getByRole("button", { name: "Accept invitation" }).click();
  await expect(page.getByText("accepted", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark me ready" }).click();
  await expect(page.getByText("You're marked ready for this session.")).toBeVisible();

  await page.getByLabel("Message your host").fill("Looking forward to it.");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByText("Looking forward to it.")).toBeVisible();

  await page.getByLabel("Display name").fill("Guest Example");
  await page.getByLabel("Headline").fill("Community storyteller");
  await page.getByLabel("About you").fill("I enjoy sharing local stories.");
  await page.getByRole("button", { name: "Save guest profile" }).click();
  await expect(page.getByText("Guest profile saved.")).toBeVisible();

  await page.getByLabel("Tell us why you'd like to join a conversation").fill("I would love to talk about community media.");
  await page.getByRole("button", { name: "Submit application" }).click();
  await expect(page.getByText("Your guest application was submitted for review.")).toBeVisible();
});

test("Challenge Hub joins a published challenge and displays server progress", async ({ page }) => {
  await page.route("https://esm.sh/@supabase/supabase-js@2", route => route.fulfill({
    status: 200, contentType: "text/javascript",
    body: `
      const user = ${JSON.stringify(user)};
      let participant = null;
      const challenge = { id:"challenge-1", title:"Listen Wide", description:"Discover independent voices.", category:"weekly", icon:"✦", metric_key:"unique_shows", goal:3, reward_points:25, starts_at:null, ends_at:null };
      function query(table){
        const q={select(){return q;},eq(){return q;},in(){return q;},order(){return q;},limit(){return q;},
          then(resolve,reject){const data=table==="podcast_challenges"?[challenge]:participant?[participant]:[];return Promise.resolve({data,error:null}).then(resolve,reject);}};
        return q;
      }
      export function createClient(){
        return {auth:{async getUser(){return {data:{user},error:null};}},from:query,
          async rpc(name,args){
            if(name==="join_podcast_challenge"){participant={id:"part-1",challenge_id:args.p_challenge_id,status:"active",progress:1,period_key:"2026-W49",updated_at:new Date().toISOString()};return {data:participant,error:null};}
            if(name==="refresh_podcast_challenge_progress")return {data:{refreshed:true,new_completions:0,points_awarded:0},error:null};
            return {data:null,error:{message:"Unexpected RPC"}};
          }};
      }
    `
  }));
  await page.goto("/challenges.html");
  await expect(page.getByRole("heading", { name: "Community Challenges." })).toBeVisible();
  await expect(page.getByText("Listen Wide")).toBeVisible();
  await page.getByRole("button", { name: "Join challenge" }).click();
  await expect(page.getByText("1 / 3 · 33%")).toBeVisible();
  await expect(page.getByRole("button", { name: "Joined" })).toBeDisabled();
  await expect(page.locator("[data-challenge-status]")).toContainText("You're in");
});
