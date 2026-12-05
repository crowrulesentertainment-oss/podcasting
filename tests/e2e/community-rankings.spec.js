import { test, expect } from "@playwright/test";

const user={id:"community-member-1",email:"member@example.test"};

test("Community directory joins a public circle and publishes a discussion", async ({page})=>{
 await page.route("https://esm.sh/@supabase/supabase-js@2",route=>route.fulfill({
  status:200,contentType:"text/javascript",
  body:`
   const user=${JSON.stringify(user)};
   const state={
    podcast_community_circles:[{id:"circle-1",name:"Storytellers",description:"A circle for independent stories.",category:"Storytelling",is_public:true,is_featured:true,community_rules:"Be kind.",branch_key:"podcasting"}],
    podcast_community_circle_members:[],
    podcast_community_circle_posts:[]
   };
   function query(table){
    let filters=[],op="select",payload=null;
    const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},in(k,v){filters.push([k,v]);return q;},is(k,v){filters.push([k,v]);return q;},order(){return q;},limit(){return q;},
     insert(v){op="insert";payload=v;return q;},
     then(resolve,reject){return Promise.resolve({data:run(),error:null}).then(resolve,reject);}};
    function run(){
     const rows=state[table]||[];
     const matches=row=>filters.every(([k,v])=>Array.isArray(v)?v.includes(row[k]):row[k]===v);
     if(op==="insert"){const values=Array.isArray(payload)?payload:[payload];values.forEach(v=>rows.push(table==="podcast_community_circle_posts"?{deleted_at:null,...v}:v));return values;}
     return rows.filter(matches);
    }
    return q;
   }
   export function createClient(){return {auth:{async getUser(){return {data:{user},error:null};}},from:query};}
  `
 }));
 await page.goto("/community.html");
 await expect(page.getByRole("heading",{name:"Podcasting Community."})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Storytellers"})).toBeVisible();
 await page.getByRole("button",{name:"Join public circle"}).click();
 await expect(page.getByText("Member",{exact:true})).toBeVisible();
 await page.getByLabel("Start a conversation").fill("Glad to join this circle.");
 await page.getByRole("button",{name:"Post"}).click();
 await expect(page.getByText("Glad to join this circle.")).toBeVisible();
});

test("Rankings switches between public listener, play and reviewer boards", async ({page})=>{
 await page.route("https://esm.sh/@supabase/supabase-js@2",route=>route.fulfill({
  status:200,contentType:"text/javascript",
  body:`
   export function createClient(){return {async rpc(name){
    if(name==="get_public_podcast_listener_leaderboard")return {data:[{display_name:"Listener One",username:"listener1",completed_episodes:22,badge_count:3}],error:null};
    if(name==="get_public_podcast_listener_play_leaderboard")return {data:[{display_name:"Listener Two",username:"listener2",qualified_plays:45,unique_episodes:18,badge_count:2}],error:null};
    if(name==="get_podcast_monthly_reviewer_leaderboard")return {data:[{display_name:"Reviewer One",username:"reviewer1",helpful_votes:12,review_count:8,leaderboard_rank:1}],error:null};
    return {data:[],error:null};
   }};}
  `
 }));
 await page.goto("/rankings.html");
 await expect(page.getByText("Listener One")).toBeVisible();
 await page.getByRole("button",{name:"Qualified plays"}).click();
 await expect(page.getByText("Listener Two")).toBeVisible();
 await page.getByRole("button",{name:"Reviewers"}).click();
 await expect(page.getByText("Reviewer One")).toBeVisible();
});
