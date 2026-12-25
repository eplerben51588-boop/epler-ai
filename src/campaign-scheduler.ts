import type { CampaignApprovalPlan, ApprovalPlatform } from "./campaign-approval";

export interface ScheduledCampaignAccount {
  platform: ApprovalPlatform;
  accountId: string;
  connectionId: string;
}
export interface ScheduledCampaignPost {
  dayNumber: number;
  videoNumber: number;
  platform: ApprovalPlatform;
  accountId: string;
  connectionId: string;
  scheduledAt: string;
  idempotencyKey: string;
}
export interface ScheduledGenerationJob {
  dayNumber: number;
  videoNumber: number;
  scheduledAt: string;
  idempotencyKey: string;
  postKeys: string[];
}
export interface CampaignSchedule {
  posts: ScheduledCampaignPost[];
  generationJobs: ScheduledGenerationJob[];
}

function addDays(date: string, count: number): string {
  const value = new Date(date + "T00:00:00.000Z");
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

/** Convert a wall-clock time in an IANA timezone to an unambiguous UTC instant. */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Error("Invalid local campaign date or posting time.");
  }
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23"
  });
  let guess = target;
  for (let i = 0; i < 4; i++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess))
      .filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
    const represented = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
    const next = guess + (target - represented);
    if (next === guess) break;
    guess = next;
  }
  const check = formatter.formatToParts(new Date(guess));
  const values = Object.fromEntries(check.filter(part => part.type !== "literal").map(part => [part.type, part.value]));
  if (values.year !== String(year) || values.month !== String(month).padStart(2,"0") ||
      values.day !== String(day).padStart(2,"0") || values.hour !== String(hour).padStart(2,"0") ||
      values.minute !== String(minute).padStart(2,"0")) {
    throw new Error("A requested posting time does not exist in the selected timezone because of a clock transition.");
  }
  return new Date(guess).toISOString();
}

export function buildCampaignSchedule(
  plan: CampaignApprovalPlan,
  accounts: ScheduledCampaignAccount[],
  startDay = 1,
  maxDays = 30
): CampaignSchedule {
  if (!plan.campaignId?.trim() || plan.videosPerDay !== 3 || !Number.isInteger(plan.totalVideos) || plan.totalVideos < 3 ||
      !Array.isArray(plan.postingTimes) || plan.postingTimes.length !== 3 ||
      plan.postingTimes.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
      !Array.isArray(plan.platforms) || !plan.platforms.length ||
      new Set(plan.platforms).size !== plan.platforms.length ||
      !Number.isInteger(startDay) || startDay < 1 ||
      !Number.isInteger(maxDays) || maxDays < 1 || maxDays > 30) {
    throw new Error("Campaign schedule must contain three valid daily posting slots, unique platforms, and a valid bounded page.");
  }
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(plan.startDate) || !validDate(plan.endDateInclusive)) {
    throw new Error("Campaign dates must be valid calendar dates.");
  }
  const start = Date.parse(plan.startDate + "T00:00:00Z");
  const end = Date.parse(plan.endDateInclusive + "T00:00:00Z");
  if (end < start || Math.floor((end - start) / 86400000 + 1) * 3 !== plan.totalVideos) {
    throw new Error("Campaign dates and total video count do not match.");
  }
  const accountMap = new Map<string, ScheduledCampaignAccount>();
  for (const account of accounts) {
    if (!account.accountId?.trim() || !account.connectionId?.trim() ||
        accountMap.has(account.platform)) {
      throw new Error("Each selected platform must map to exactly one unique authorized account and connection.");
    }
    accountMap.set(account.platform, account);
  }
  for (const platform of plan.platforms) {
    if (!accountMap.has(platform)) throw new Error("Every selected platform needs one authorized account.");
  }
  const posts: ScheduledCampaignPost[] = [];
  const generationJobs: ScheduledGenerationJob[] = [];
  const days = Math.floor((end - start) / 86400000) + 1;
  if (startDay > days) throw new Error("Campaign schedule page starts after the campaign end date.");
  for (let day = startDay; day <= Math.min(days, startDay + maxDays - 1); day++) {
    const date = addDays(plan.startDate, day - 1);
    for (let video = 1; video <= 3; video++) {
      const scheduledAt = zonedTimeToUtc(date, plan.postingTimes[video - 1], plan.timeZone);
      const postKeys: string[] = [];
      for (const platform of plan.platforms) {
        const account = accountMap.get(platform)!;
        const key = ["campaign", plan.campaignId, "day", day, "video", video, platform, "publish"].join(":");
        postKeys.push(key);
        posts.push({dayNumber:day,videoNumber:video,platform,accountId:account.accountId,
          connectionId:account.connectionId,scheduledAt,idempotencyKey:key});
      }
      generationJobs.push({dayNumber:day,videoNumber:video,scheduledAt,
        idempotencyKey:["campaign",plan.campaignId,"day",day,"video",video,"generator","generate"].join(":"),
        postKeys});
    }
  }
  return {posts,generationJobs};
}
