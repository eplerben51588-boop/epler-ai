import { describe, expect, it } from "vitest";
import { buildCampaignPlan } from "./campaign";

describe("campaign duration planner", () => {
  it("plans a three-day food campaign with three videos each day", () => {
    const result = buildCampaignPlan({ durationValue: 3, durationUnit: "days", niche: "food", startDate: "2027-01-10", platforms: ["facebook", "tiktok"] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.days).toBe(3);
    expect(result.plan.totalVideos).toBe(9);
    expect(result.plan.niche).toBe("food");
    expect(result.plan.platforms).toEqual(["facebook", "tiktok"]);
  });

  it("uses calendar months and clamps month-end dates", () => {
    const result = buildCampaignPlan({ durationValue: 1, durationUnit: "months", startDate: "2027-01-31" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.endDateInclusive).toBe("2027-02-27");
    expect(result.plan.days).toBe(28);
    expect(result.plan.totalVideos).toBe(84);
  });

  it("handles leap-year annual campaigns", () => {
    const result = buildCampaignPlan({ durationValue: 1, durationUnit: "years", startDate: "2028-01-01" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.days).toBe(366);
    expect(result.plan.totalVideos).toBe(1098);
  });

  it("auto-selects a general niche when none is supplied", () => {
    const result = buildCampaignPlan({ durationValue: 1, durationUnit: "weeks", startDate: "2027-01-01" });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.plan.nicheWasAutoSelected).toBe(true);
    expect(result.plan.totalVideos).toBe(21);
  });


  it("rejects arrays, unknown fields, and non-plain campaign objects", () => {
    expect(buildCampaignPlan([]).ok).toBe(false);
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", unexpected: true }).ok).toBe(false);
    expect(buildCampaignPlan(Object.assign(Object.create(null), { durationValue: 1, durationUnit: "days" })).ok).toBe(false);
  });

  it("rejects duplicate platforms instead of silently removing them", () => {
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", platforms: ["facebook", "facebook"] }).ok).toBe(false);
  });

  it("rejects non-text or overlong niches instead of coercing or truncating them", () => {
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", niche: 42 }).ok).toBe(false);
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", niche: "x".repeat(161) }).ok).toBe(false);
  });

  it("rejects invalid dates, time zones, and unsupported platforms", () => {
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", startDate: "2027-02-30" }).ok).toBe(false);
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", startDate: "2027-01-01", timeZone: "Mars/Olympus" }).ok).toBe(false);
    expect(buildCampaignPlan({ durationValue: 1, durationUnit: "days", startDate: "2027-01-01", platforms: ["unknown"] }).ok).toBe(false);
  });
});
