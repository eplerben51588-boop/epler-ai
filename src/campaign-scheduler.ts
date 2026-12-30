import type { CampaignApprovalPlan, ApprovalPlatform } from "./campaign-approval";

class CampaignScheduleValidationError extends Error {}
class CampaignScheduleInspectionError extends Error {}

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
    throw new CampaignScheduleValidationError("Invalid local campaign date or posting time.");
  }
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  // setUTCFullYear avoids Date.UTC's special remapping of years 0000–0099.
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(year, month - 1, day);
  calendarDate.setUTCHours(hour, minute, 0, 0);
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 ||
      calendarDate.getUTCDate() !== day) {
    throw new CampaignScheduleValidationError("Invalid local campaign calendar date.");
  }
  const target = calendarDate.getTime();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone, year:"numeric", month:"2-digit", day:"2-digit",
    hour:"2-digit", minute:"2-digit", hourCycle:"h23"
  });
  const localParts = (instant: number) => Object.fromEntries(
    formatter.formatToParts(new Date(instant))
      .filter(part => part.type !== "literal")
      .map(part => [part.type, Number(part.value)])
  );
  const matchesTarget = (instant: number) => {
    const parts = localParts(instant);
    return parts.year === year && parts.month === month && parts.day === day &&
      parts.hour === hour && parts.minute === minute;
  };

  // Sample both sides of the requested wall-clock time. A DST fall-back can
  // map one local minute to two UTC instants; neither should be chosen silently.
  const offsets = new Set<number>();
  for (const sample of [target - 36 * 60 * 60 * 1000, target, target + 36 * 60 * 60 * 1000]) {
    const parts = localParts(sample);
    // Date.UTC remaps years 0000–0099 to 1900–1999. Build the
    // represented wall-clock value with setUTCFullYear to preserve the year.
    const representedDate = new Date(0);
    representedDate.setUTCFullYear(parts.year, parts.month - 1, parts.day);
    representedDate.setUTCHours(parts.hour, parts.minute, 0, 0);
    offsets.add(representedDate.getTime() - sample);
  }
  const candidates = [...offsets]
    .map(offset => target - offset)
    .filter(matchesTarget);
  const uniqueCandidates = [...new Set(candidates)];

  if (uniqueCandidates.length === 0) {
    throw new CampaignScheduleValidationError("A requested posting time does not exist in the selected timezone because of a clock transition.");
  }
  if (uniqueCandidates.length > 1) {
    throw new CampaignScheduleValidationError("A requested posting time is ambiguous in the selected timezone because the clock repeats.");
  }
  return new Date(uniqueCandidates[0]).toISOString();
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  try {
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
  } catch {
    throw new CampaignScheduleInspectionError("Campaign schedule input could not be safely inspected.");
  }
}

function hasOnlyKeys(value: object, allowed: string[]): boolean {
  try {
    return Reflect.ownKeys(value).every(key => {
      if (typeof key !== "string" || !allowed.includes(key)) return false;
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      return !!descriptor && descriptor.enumerable === true &&
        Object.prototype.hasOwnProperty.call(descriptor, "value");
    });
  } catch {
    throw new CampaignScheduleInspectionError("Campaign schedule input could not be safely inspected.");
  }
}

function isSafeDenseArray(value: unknown): value is unknown[] {
  try {
    if (!Array.isArray(value)) return false;
    const keys = Reflect.ownKeys(value);
    if (keys.length !== value.length + 1 || !keys.includes("length")) return false;
    for (let index = 0; index < value.length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
      if (!descriptor || descriptor.enumerable !== true ||
          !Object.prototype.hasOwnProperty.call(descriptor, "value")) return false;
    }
    return keys.every(key => key === "length" ||
      (typeof key === "string" && /^(0|[1-9]\d*)$/.test(key) &&
       Number(key) < value.length));
  } catch {
    throw new CampaignScheduleInspectionError("Campaign schedule input could not be safely inspected.");
  }
}

function buildCampaignScheduleUnchecked(
  plan: CampaignApprovalPlan,
  accounts: ScheduledCampaignAccount[],
  startDay = 1,
  maxDays = 30
): CampaignSchedule {
  const allowedPlatforms = new Set<ApprovalPlatform>(["facebook", "tiktok", "threads", "instagram"]);
  const planKeys = ["campaignId","revision","startDate","endDateInclusive","timeZone","niche","nicheWasAutoSelected",
    "videosPerDay","totalVideos","postingTimes","platforms","accounts","provider","modelId","catalogRevision",
    "estimatedCostUsd","maxSpendUsd"];
  const planAccountsValid = isPlainObject(plan) && hasOnlyKeys(plan, planKeys) &&
    isSafeDenseArray(plan.accounts) &&
    Array.from(plan.accounts).every(account => isPlainObject(account) &&
      hasOnlyKeys(account, ["platform","accountId"]) &&
      allowedPlatforms.has(account.platform as ApprovalPlatform) &&
      typeof account.accountId === "string" && !!account.accountId.trim());
  const runtimeAccountsValid = isSafeDenseArray(accounts) &&
    Array.from(accounts).every(account => isPlainObject(account) &&
      hasOnlyKeys(account, ["platform","accountId","connectionId"]) &&
      allowedPlatforms.has(account.platform as ApprovalPlatform) &&
      typeof account.accountId === "string" && !!account.accountId.trim() &&
      typeof account.connectionId === "string" && !!account.connectionId.trim());
  if (!isPlainObject(plan) || !hasOnlyKeys(plan, planKeys) ||
      (plan.nicheWasAutoSelected !== undefined && typeof plan.nicheWasAutoSelected !== "boolean") ||
      typeof plan.timeZone !== "string" || typeof plan.niche !== "string" ||
      !planAccountsValid || !runtimeAccountsValid ||
      typeof plan.campaignId !== "string" || !plan.campaignId.trim() || plan.campaignId.length > 128 ||
      /[\u0000-\u001f\u007f:]/.test(plan.campaignId) ||
      plan.videosPerDay !== 3 || !Number.isSafeInteger(plan.totalVideos) || plan.totalVideos < 3 ||
      !isSafeDenseArray(plan.postingTimes) || plan.postingTimes.length !== 3 ||
      Array.from(plan.postingTimes).some(time => typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) ||
      new Set(plan.postingTimes).size !== 3 ||
      !isSafeDenseArray(plan.platforms) || !plan.platforms.length ||
      Array.from(plan.platforms).some(platform => !allowedPlatforms.has(platform)) ||
      new Set(plan.platforms).size !== plan.platforms.length ||
      !Number.isSafeInteger(startDay) || startDay < 1 ||
      !Number.isSafeInteger(maxDays) || maxDays < 1 || maxDays > 30) {
    throw new CampaignScheduleValidationError("Campaign schedule must contain a valid identity, strict account records, three unique daily posting slots, supported platforms, and a bounded page.");
  }
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00.000Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(plan.startDate) || !validDate(plan.endDateInclusive)) {
    throw new CampaignScheduleValidationError("Campaign dates must be valid calendar dates.");
  }
  const start = Date.parse(plan.startDate + "T00:00:00Z");
  const end = Date.parse(plan.endDateInclusive + "T00:00:00Z");
  if (end < start || Math.floor((end - start) / 86400000 + 1) * 3 !== plan.totalVideos) {
    throw new CampaignScheduleValidationError("Campaign dates and total video count do not match.");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: plan.timeZone }).format(new Date(0));
  } catch {
    throw new CampaignScheduleValidationError("Campaign timezone must be a valid IANA timezone.");
  }
  const approvedAccounts = new Map<ApprovalPlatform, string>();
  for (const approved of plan.accounts) {
    if (!approved || typeof approved !== "object" || !allowedPlatforms.has(approved.platform) ||
        typeof approved.accountId !== "string" || !approved.accountId.trim() ||
        approvedAccounts.has(approved.platform)) {
      throw new CampaignScheduleValidationError("Approved campaign accounts must have one unambiguous account per platform.");
    }
    approvedAccounts.set(approved.platform, approved.accountId);
  }
  const accountMap = new Map<string, ScheduledCampaignAccount>();
  for (const account of accounts) {
    if (!account || typeof account !== "object" || !allowedPlatforms.has(account.platform) ||
        typeof account.accountId !== "string" || !account.accountId.trim() ||
        typeof account.connectionId !== "string" || !account.connectionId.trim() ||
        accountMap.has(account.platform)) {
      throw new CampaignScheduleValidationError("Each selected platform must map to exactly one unique authorized account and connection.");
    }
    accountMap.set(account.platform, account);
  }
  for (const platform of plan.platforms) {
    const account = accountMap.get(platform);
    if (!account || approvedAccounts.get(platform) !== account.accountId) {
      throw new CampaignScheduleValidationError("Every selected platform must use the exact account recorded in the approved campaign plan.");
    }
  }
  if (accountMap.size !== plan.platforms.length || approvedAccounts.size !== plan.platforms.length ||
      [...approvedAccounts.keys()].some(platform => !plan.platforms.includes(platform))) {
    throw new CampaignScheduleValidationError("Scheduled accounts must match the approved platform and account selection exactly.");
  }
  const posts: ScheduledCampaignPost[] = [];
  const generationJobs: ScheduledGenerationJob[] = [];
  const days = Math.floor((end - start) / 86400000) + 1;
  if (startDay > days) throw new CampaignScheduleValidationError("Campaign schedule page starts after the campaign end date.");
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


/** Reject hostile proxies and accessor-backed inputs without leaking reflection errors. */
export function buildCampaignSchedule(
  plan: CampaignApprovalPlan,
  accounts: ScheduledCampaignAccount[],
  startDay = 1,
  maxDays = 30
): CampaignSchedule {
  try {
    return buildCampaignScheduleUnchecked(plan, accounts, startDay, maxDays);
  } catch (error) {
    if (error instanceof CampaignScheduleValidationError) throw error;
    throw new Error("Campaign schedule input is malformed or could not be safely inspected.");
  }
}
