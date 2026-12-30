import { describe, expect, it } from "vitest";
import type { CampaignApprovalPlan } from "./campaign-approval";
import { buildCampaignSchedule, zonedTimeToUtc } from "./campaign-scheduler";

const plan: CampaignApprovalPlan = {
  campaignId:"campaign-1",revision:"1",startDate:"2027-01-01",endDateInclusive:"2027-01-02",
  timeZone:"Asia/Manila",niche:"general",videosPerDay:3,totalVideos:6,
  postingTimes:["09:00","14:00","19:00"],platforms:["facebook","tiktok"],
  accounts:[{platform:"facebook",accountId:"page-1"},{platform:"tiktok",accountId:"user-1"}],
  provider:"fal.ai",modelId:"model",catalogRevision:"rev1",estimatedCostUsd:2,maxSpendUsd:3
};
describe("campaign scheduler",()=>{
 it("creates three generation jobs per day and platform-specific scheduled posts",()=>{
  const result=buildCampaignSchedule(plan,[
   {platform:"facebook",accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok",accountId:"user-1",connectionId:"conn-tt"}
  ]);
  expect(result.generationJobs).toHaveLength(6);
  expect(result.posts).toHaveLength(12);
  expect(result.generationJobs[0].postKeys).toHaveLength(2);
  expect(result.posts[0].scheduledAt).toBe("2027-01-01T01:00:00.000Z");
  expect(new Set(result.posts.map(x=>x.idempotencyKey)).size).toBe(12);
 });
 it("uses the campaign timezone rather than server timezone",()=>{
  expect(zonedTimeToUtc("2027-01-01","09:00","Asia/Manila")).toBe("2027-01-01T01:00:00.000Z");
  expect(zonedTimeToUtc("2027-01-01","09:00","UTC")).toBe("2027-01-01T09:00:00.000Z");
 });
 it("preserves ISO years below 0100 during timezone conversion",()=>{
  expect(zonedTimeToUtc("0001-01-01","09:00","UTC")).toBe("0001-01-01T09:00:00.000Z");
  expect(zonedTimeToUtc("0099-12-31","23:30","UTC")).toBe("0099-12-31T23:30:00.000Z");
 });
 it("rejects impossible local calendar dates in the timezone conversion helper",()=>{
  expect(()=>zonedTimeToUtc("2027-02-30","09:00","Asia/Manila")).toThrow(/calendar date/);
  expect(()=>zonedTimeToUtc("2027-13-01","09:00","UTC")).toThrow(/calendar date/);
 });
 it("rejects nonexistent and ambiguous daylight-saving posting times",()=>{
  expect(()=>zonedTimeToUtc("2027-03-14","02:30","America/New_York")).toThrow(/does not exist/);
  expect(()=>zonedTimeToUtc("2027-11-07","01:30","America/New_York")).toThrow(/ambiguous/);
 });
 it("rejects mismatched totals and missing platform accounts",()=>{
  expect(()=>buildCampaignSchedule({...plan,totalVideos:9},[])).toThrow();
  expect(()=>buildCampaignSchedule(plan,[{platform:"facebook",accountId:"page-1",connectionId:"conn-fb"}])).toThrow();
 });
 it("rejects duplicate platforms and ambiguous duplicate account mappings",()=>{
  expect(()=>buildCampaignSchedule({...plan,platforms:["facebook","facebook"]},[
   {platform:"facebook",accountId:"page-1",connectionId:"conn-fb"}
  ])).toThrow();
  expect(()=>buildCampaignSchedule(plan,[
   {platform:"facebook",accountId:"page-1",connectionId:"conn-fb"},
   {platform:"facebook",accountId:"page-2",connectionId:"conn-fb-2"},
   {platform:"tiktok",accountId:"user-1",connectionId:"conn-tt"}
  ])).toThrow();
 });
 it("rejects impossible calendar dates, malformed posting times, and incomplete account identity",()=>{
  expect(()=>buildCampaignSchedule({...plan,startDate:"2027-02-30",endDateInclusive:"2027-03-03",totalVideos:12},[
   {platform:"facebook",accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok",accountId:"user-1",connectionId:"conn-tt"}
  ])).toThrow();
  expect(()=>buildCampaignSchedule({...plan,postingTimes:["9am","14:00","19:00"]},[
   {platform:"facebook",accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok",accountId:"user-1",connectionId:"conn-tt"}
  ])).toThrow();
  expect(()=>buildCampaignSchedule(plan,[
   {platform:"facebook",accountId:"",connectionId:"conn-fb"},
   {platform:"tiktok",accountId:"user-1",connectionId:"conn-tt"}
  ])).toThrow();
 });


 it("rejects account substitution and account/platform drift from the approved plan",()=>{
  const accounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  expect(()=>buildCampaignSchedule(plan,[{...accounts[0],accountId:"different-page"},accounts[1]])).toThrow(/exact account recorded/);
  expect(()=>buildCampaignSchedule({...plan,accounts:[...plan.accounts,{platform:"threads",accountId:"thread-1"}]},accounts)).toThrow();
  expect(()=>buildCampaignSchedule(plan,[...accounts,{platform:"threads",accountId:"thread-1",connectionId:"conn-th"}])).toThrow();
 });
 it("rejects extra fields, inherited objects, and sparse runtime schedule arrays",()=>{
  const validAccounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  expect(()=>buildCampaignSchedule({...plan,unexpected:"field"} as never,validAccounts)).toThrow();
  expect(()=>buildCampaignSchedule({...plan,accounts:[{...plan.accounts[0],ownerId:"other"},plan.accounts[1]]} as never,validAccounts)).toThrow();
  const inheritedPlan=Object.assign(Object.create({inherited:true}),plan);
  expect(()=>buildCampaignSchedule(inheritedPlan,validAccounts)).toThrow();
  const sparseTimes=["09:00","14:00"] as string[];
  sparseTimes.length=3;
  expect(()=>buildCampaignSchedule({...plan,postingTimes:sparseTimes},validAccounts)).toThrow();
  const sparsePlatforms=["facebook"] as ("facebook"|"tiktok")[];
  sparsePlatforms.length=2;
  expect(()=>buildCampaignSchedule({...plan,platforms:sparsePlatforms},validAccounts)).toThrow();
  const sparseAccounts=validAccounts.slice();
  delete (sparseAccounts as unknown[])[1];
  expect(()=>buildCampaignSchedule(plan,sparseAccounts)).toThrow();
 });
 it("rejects malformed campaign identity, unsupported platforms, duplicate times, and invalid timezones",()=>{
  const accounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  expect(()=>buildCampaignSchedule({...plan,campaignId:"bad:identity"},accounts)).toThrow();
  expect(()=>buildCampaignSchedule({...plan,campaignId:"bad\u0000identity"},accounts)).toThrow();
  expect(()=>buildCampaignSchedule({...plan,platforms:["myspace" as "facebook"]},accounts)).toThrow();
  expect(()=>buildCampaignSchedule({...plan,postingTimes:["09:00","09:00","19:00"]},accounts)).toThrow();
  expect(()=>buildCampaignSchedule({...plan,timeZone:"Not/A_Timezone"},accounts)).toThrow(/timezone/);
  expect(()=>buildCampaignSchedule(plan,accounts,1.5,30)).toThrow();
 });

 it("rejects non-enumerable and accessor-backed records without invoking getters",()=>{
  const validAccounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  const hiddenPlan={...plan};
  Object.defineProperty(hiddenPlan,"niche",{value:"hidden",enumerable:false});
  expect(()=>buildCampaignSchedule(hiddenPlan as never,validAccounts)).toThrow();
  const hiddenAccount={...validAccounts[0]};
  Object.defineProperty(hiddenAccount,"accountId",{value:"page-1",enumerable:false});
  expect(()=>buildCampaignSchedule(plan,[hiddenAccount as never,validAccounts[1]])).toThrow();
  let getterCalled=false;
  const getterPlan={...plan};
  Object.defineProperty(getterPlan,"niche",{enumerable:true,get(){getterCalled=true;return "general";}});
  expect(()=>buildCampaignSchedule(getterPlan as never,validAccounts)).toThrow();
  expect(getterCalled).toBe(false);
  const getterAccountsPlan={...plan};
  Object.defineProperty(getterAccountsPlan,"accounts",{enumerable:true,get(){getterCalled=true;return plan.accounts;}});
  expect(()=>buildCampaignSchedule(getterAccountsPlan as never,validAccounts)).toThrow();
  expect(getterCalled).toBe(false);
  const accessorTimes=["09:00","14:00","19:00"];
  Object.defineProperty(accessorTimes,"1",{enumerable:true,configurable:true,get(){getterCalled=true;return "14:00";}});
  expect(()=>buildCampaignSchedule({...plan,postingTimes:accessorTimes},validAccounts)).toThrow();
  expect(getterCalled).toBe(false);
 });
 it("fails closed when proxy reflection traps throw",()=>{
  const validAccounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  const hostilePlan=new Proxy(plan,{ownKeys(){throw new Error("blocked");}});
  expect(()=>buildCampaignSchedule(hostilePlan,validAccounts)).toThrow(/malformed|safely inspected/);
  const hostileArray=new Proxy(validAccounts,{getOwnPropertyDescriptor(){throw new Error("blocked");}});
  expect(()=>buildCampaignSchedule(plan,hostileArray)).toThrow(/malformed|safely inspected/);
 });
 it("pages long campaigns in bounded chunks with stable global day keys",()=>{
  const longPlan={...plan,endDateInclusive:"2027-03-06",totalVideos:195};
  const accounts=[
   {platform:"facebook" as const,accountId:"page-1",connectionId:"conn-fb"},
   {platform:"tiktok" as const,accountId:"user-1",connectionId:"conn-tt"}
  ];
  const first=buildCampaignSchedule(longPlan,accounts,1,30);
  const second=buildCampaignSchedule(longPlan,accounts,31,30);
  const final=buildCampaignSchedule(longPlan,accounts,61,30);
  expect(first.generationJobs).toHaveLength(90);
  expect(second.generationJobs).toHaveLength(90);
  expect(final.generationJobs).toHaveLength(15);
  expect(second.generationJobs[0].dayNumber).toBe(31);
  expect(second.generationJobs[0].idempotencyKey).toContain(":day:31:");
  expect(()=>buildCampaignSchedule(longPlan,accounts,66,30)).toThrow(/after the campaign end date/);
 });
});
