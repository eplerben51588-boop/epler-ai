import { describe, expect, it } from "vitest";
import { canonicalCampaignApprovalSnapshot, digestCampaignApprovalSnapshot, validateCampaignApproval, type CampaignApprovalPlan, type AuthorizedSocialAccount, type CampaignApproval } from "./campaign-approval";
const plan: CampaignApprovalPlan = { campaignId:"camp-1",revision:"rev-1",startDate:"2027-01-01",endDateInclusive:"2027-01-07",timeZone:"Asia/Manila",niche:"food",videosPerDay:3,totalVideos:21,postingTimes:["09:00","14:00","19:00"],platforms:["facebook","instagram"],accounts:[{platform:"facebook",accountId:"fb-1"},{platform:"instagram",accountId:"ig-1"}],provider:"fal.ai",modelId:"reviewed-model",catalogRevision:"cat-1",estimatedCostUsd:12,maxSpendUsd:15 };
const accounts: AuthorizedSocialAccount[] = [
 {platform:"facebook",accountId:"fb-1",ownerId:"owner-1",active:true,grantedScopes:["pages_manage_posts"]},
 {platform:"instagram",accountId:"ig-1",ownerId:"owner-1",active:true,grantedScopes:["instagram_content_publish"]}
];
async function approved(p=plan): Promise<CampaignApproval> { const s=canonicalCampaignApprovalSnapshot(p); return {ownerId:"owner-1",planSnapshot:s,planDigest:await digestCampaignApprovalSnapshot(s),status:"approved",approvedAt:"2026-12-25T00:00:00.000Z",expiresAt:"2027-01-01T00:00:00.000Z",approvedBy:"owner-1"}; }
describe("campaign approval gate",()=>{
 it("requires explicit approval before execution",async()=>{const r=await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,now:Date.parse("2026-12-26")});expect(r.ok).toBe(false);expect(r.reason).toMatch(/not been approved/);});
 it("allows the exact approved plan",async()=>{const r=await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,approval:await approved(),now:Date.parse("2026-12-26")});expect(r.ok).toBe(true);});
 it("invalidates changes to schedule, account, provider, model, or budget",async()=>{const a=await approved();for(const changed of [{...plan,startDate:"2027-01-02"},{...plan,accounts:[{platform:"facebook" as const,accountId:"fb-other"},{platform:"instagram" as const,accountId:"ig-1"}]},{...plan,provider:"Runway"},{...plan,modelId:"other-model"},{...plan,maxSpendUsd:20}]){expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan:changed,accounts,approval:a,now:Date.parse("2026-12-26")})).ok).toBe(false);}});
 it("rejects revoked, expired, and other-owner approvals",async()=>{const a=await approved();expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,approval:{...a,status:"revoked"},now:Date.parse("2026-12-26")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,approval:a,now:Date.parse("2027-01-02")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,approval:{...a,ownerId:"other"},now:Date.parse("2026-12-26")})).ok).toBe(false);});
 it("rejects missing, inactive, or under-scoped accounts",async()=>{const a=await approved();expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts:accounts.slice(0,1),approval:a,now:Date.parse("2026-12-26")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts:[...accounts,accounts[0]],approval:a,now:Date.parse("2026-12-26")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts:accounts.map(x=>({...x,active:false})),approval:a,now:Date.parse("2026-12-26")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts:accounts.map(x=>({...x,grantedScopes:[]})),approval:a,now:Date.parse("2026-12-26")})).ok).toBe(false);});
 it("rejects ambiguous platform mappings and unsafe campaign identities",async()=>{
   const duplicatePlatformPlan={...plan,platforms:["facebook" as const],accounts:[{platform:"facebook" as const,accountId:"fb-1"},{platform:"facebook" as const,accountId:"fb-2"}]};
   const duplicatePlatformAccounts=[...accounts,{...accounts[0],accountId:"fb-2"}];
   expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan:duplicatePlatformPlan,accounts:duplicatePlatformAccounts,now:Date.parse("2026-12-26")})).ok).toBe(false);
   for (const campaignId of ["bad:identity","bad\u0000identity","x".repeat(129)]) {
     expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan:{...plan,campaignId},accounts,now:Date.parse("2026-12-26")})).ok).toBe(false);
   }
 });
 it("rejects budget overruns and cross-owner actors",async()=>{expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"intruder",plan,accounts,approval:await approved(),now:Date.parse("2026-12-26")})).ok).toBe(false);expect((await validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan:{...plan,estimatedCostUsd:16},accounts,approval:await approved(),now:Date.parse("2026-12-26")})).ok).toBe(false);});
 it("canonicalizes object key order but binds all plan fields",async()=>{const s=canonicalCampaignApprovalSnapshot(plan);expect(s).toBe(canonicalCampaignApprovalSnapshot({...plan,platforms:[...plan.platforms].reverse()}));expect(await digestCampaignApprovalSnapshot(s)).toHaveLength(64);});
 it("preflights direct snapshot input without invoking getters or proxy traps",()=>{
   let getterCalls=0;
   const accessorPlan={...plan} as Record<string,unknown>;
   Object.defineProperty(accessorPlan,"niche",{enumerable:true,get(){getterCalls++;return "food";}});
   const hiddenPlan={...plan};
   Object.defineProperty(hiddenPlan,"hidden",{enumerable:false,value:true});
   const symbolPlan={...plan,[Symbol("extra")]:true};
   const sparsePlan={...plan,postingTimes:new Array(3)};
   const hostilePlan=new Proxy({}, { ownKeys(){throw new Error("blocked");} });
   for (const candidate of [accessorPlan,hiddenPlan,symbolPlan,sparsePlan,hostilePlan]) {
     expect(()=>canonicalCampaignApprovalSnapshot(candidate as never)).toThrow(/safe|dense/i);
   }
   expect(getterCalls).toBe(0);
 });
 it("rejects unsafe nested target account descriptors during snapshotting",()=>{
   let getterCalls=0;
   const target={platform:"facebook",accountId:"fb-1"} as Record<string,unknown>;
   Object.defineProperty(target,"accountId",{enumerable:true,get(){getterCalls++;return "fb-1";}});
   expect(()=>canonicalCampaignApprovalSnapshot({...plan,accounts:[target]} as never)).toThrow(/safe|dense/i);
   expect(getterCalls).toBe(0);
 });
 it("rejects malformed niche-selection flags even when snapshotting directly",()=>{
   expect(()=>canonicalCampaignApprovalSnapshot({...plan,nicheWasAutoSelected:"false"} as never)).toThrow(/must be a boolean/);
   expect(canonicalCampaignApprovalSnapshot({...plan,nicheWasAutoSelected:false})).not.toBe(canonicalCampaignApprovalSnapshot({...plan,nicheWasAutoSelected:true}));
 });
 it("rejects malformed, future-dated, and invalid approval windows",async()=>{
   const a=await approved();
   const cases: Array<{approval: unknown; now?: number}> = [
     {approval:{...a,approvedAt:"not-a-date"}},
     {approval:{...a,expiresAt:"not-a-date"}},
     {approval:{...a,approvedAt:"2027-01-02T00:00:00.000Z"}},
     {approval:{...a,expiresAt:"2026-12-25T00:00:00.000Z"}},
     {approval:null,now:Number.NaN},
     {approval:a,now:Number.NaN},
     {approval:"approved"}
   ];
   for (const item of cases) {
     await expect(validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts,approval:item.approval as never,now:item.now ?? Date.parse("2026-12-26")})).resolves.toMatchObject({ok:false});
   }
 });
 it("fails closed for malformed runtime plan data without throwing",async()=>{
   const malformed = [
     {...plan, platforms:["unknown"]},
     {...plan, niche:null},
     {...plan, nicheWasAutoSelected:"false"},
     {...plan, postingTimes:["09:00","09:00","19:00"]},
     {...plan, postingTimes:["09:00"]},
     {...plan, accounts:[{platform:"unknown",accountId:"x"}]}
   ];
   for (const candidate of malformed) {
     await expect(validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan:candidate as never,accounts,now:Date.parse("2026-12-26")})).resolves.toMatchObject({ok:false});
   }
 });
 it("rejects malformed authorized-account scopes without throwing",async()=>{
   const malformedAccounts = [{platform:"facebook",accountId:"fb-1",ownerId:"owner-1",active:true,grantedScopes:null},accounts[1]];
   await expect(validateCampaignApproval({ownerId:"owner-1",actorId:"owner-1",plan,accounts:malformedAccounts as never,now:Date.parse("2026-12-26")})).resolves.toMatchObject({ok:false});
 });
});
