import { test, expect } from "@playwright/test";
const dashboard="/prototypes/phase-3.168-manual-evidence-review.html";
const phase164={phase:"3.164",checks:[{name:"Secure context",status:"passed"},{name:"IndexedDB",status:"passed"}],manual:[{scenario:"reload test",completed:true}]};
const phase167={phase:"3.167",session:{device:"Synthetic Android",os:"Android test",browser:"Chrome",assistive:"TalkBack",overall:"pass"},checks:Array.from({length:23},(_,i)=>({key:"check-"+i,title:"Synthetic check "+i,completed:true})),summary:{completed:23,total:23}};
test("dashboard loads and starts blocked with missing reports",async({page})=>{
 await page.goto(dashboard);
 await expect(page).toHaveTitle(/Manual Evidence Review/);
 await expect(page.getByRole("status").filter({hasText:"BLOCKED"})).toBeVisible();
 await expect(page.getByRole("button",{name:"Export review report (JSON)"})).toBeDisabled();
});
test("imports reports and summarizes a complete synthetic evidence package",async({page})=>{
 await page.goto(dashboard);
 await page.locator("#phase164").setInputFiles({name:"phase-3.164.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(phase164))});
 await page.locator("#phase167").setInputFiles({name:"phase-3.167.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(phase167))});
 await expect(page.locator("#reportCount")).toHaveText("2 / 2");
 await expect(page.locator("#completion")).toHaveText("100%");
 await expect(page.locator("#gateStatus")).toContainText("eligible for human staging-readiness review only");
});
test("rejects wrong phase schema and remains blocked",async({page})=>{
 await page.goto(dashboard);
 await page.locator("#phase164").setInputFiles({name:"wrong.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(phase167))});
 await expect(page.locator("#importStatus")).toContainText("Import rejected");
 await expect(page.locator("#gateStatus")).toContainText("BLOCKED");
});
test("incomplete manual checklist blocks staging review",async({page})=>{
 await page.goto(dashboard);
 await page.locator("#phase164").setInputFiles({name:"phase-3.164.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(phase164))});
 const incomplete={...phase167,checks:phase167.checks.map((c,i)=>({...c,completed:i!==3}))};
 await page.locator("#phase167").setInputFiles({name:"phase-3.167.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(incomplete))});
 await expect(page.locator("#gateStatus")).toContainText("BLOCKED");
});
test("exports a review record and states it cannot authorize production",async({page})=>{
 await page.goto(dashboard);
 await page.locator("#phase164").setInputFiles({name:"phase-3.164.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(phase164))});
 await page.getByLabel("Reviewer alias (optional)").fill("QA");
 const dl=page.waitForEvent("download");
 await page.getByRole("button",{name:"Export review report (JSON)"}).click();
 expect((await dl).suggestedFilename()).toBe("crowrules-phase-3.168-evidence-review.json");
 await expect(page.getByText(/never means production approved/i)).toBeVisible();
});
