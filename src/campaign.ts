export const DEFAULT_CAMPAIGN_PLATFORMS = ["facebook", "tiktok", "threads", "instagram"] as const;
export type CampaignPlatform = typeof DEFAULT_CAMPAIGN_PLATFORMS[number];
export type DurationUnit = "days" | "weeks" | "months" | "years";

export interface CampaignPlan {
  duration: { value: number; unit: DurationUnit };
  niche: string;
  nicheWasAutoSelected: boolean;
  startDate: string;
  endDateInclusive: string;
  days: number;
  videosPerDay: 3;
  totalVideos: number;
  dailyPostingTimes: string[];
  timeZone: string;
  platforms: CampaignPlatform[];
  publishingEnabled: false;
  mediaGenerationEnabled: false;
  note: string;
}

const MAX_CAMPAIGN_DAYS = 3660;
const DEFAULT_NICHE = "General lifestyle, food, useful tips, and everyday discoveries";
const DEFAULT_TIMES = ["09:00", "14:00", "19:00"];
const PLATFORM_SET = new Set<string>(DEFAULT_CAMPAIGN_PLATFORMS);

function dateInTimeZone(timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value || "";
  return part("year") + "-" + part("month") + "-" + part("day");
}

function parseDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? date : null;
}

function addCalendarMonths(date: Date, count: number): Date {
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(date.getUTCDate(), lastDay)));
}

function addCalendarYears(date: Date, count: number): Date {
  const year = date.getUTCFullYear() + count;
  const month = date.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)));
}

const isoDate = (date: Date) => date.toISOString().slice(0, 10);

export function buildCampaignPlan(input: unknown):
  | { ok: true; plan: CampaignPlan }
  | { ok: false; error: string } {
  if (!input || typeof input !== "object" || Array.isArray(input) || Object.getPrototypeOf(input) !== Object.prototype) {
    return { ok: false, error: "A plain campaign plan object is required." };
  }
  const value = input as Record<string, unknown>;
  const allowedKeys = new Set(["durationValue", "durationUnit", "niche", "startDate", "timeZone", "platforms"]);
  if (Object.keys(value).some((key) => !allowedKeys.has(key))) {
    return { ok: false, error: "The campaign plan contains an unsupported field." };
  }
  if (Object.prototype.hasOwnProperty.call(value, "niche") && typeof value.niche !== "string") {
    return { ok: false, error: "niche must be text when supplied." };
  }
  if (typeof value.niche === "string" && value.niche.trim().length > 160) {
    return { ok: false, error: "niche must be 160 characters or fewer." };
  }
  if (!Number.isInteger(value.durationValue) || (value.durationValue as number) < 1 || (value.durationValue as number) > 120) {
    return { ok: false, error: "durationValue must be a whole number from 1 to 120." };
  }
  if (!["days", "weeks", "months", "years"].includes(String(value.durationUnit))) {
    return { ok: false, error: "durationUnit must be days, weeks, months, or years." };
  }

  const timeZone = typeof value.timeZone === "string" && value.timeZone.trim() ? value.timeZone.trim() : "Asia/Manila";
  try { new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date()); }
  catch { return { ok: false, error: "timeZone must be a valid IANA time-zone name." }; }

  const startText = typeof value.startDate === "string" ? value.startDate : dateInTimeZone(timeZone);
  const start = parseDate(startText);
  if (!start) return { ok: false, error: "startDate must be a real calendar date in YYYY-MM-DD format." };

  const amount = value.durationValue as number;
  let endExclusive: Date;
  switch (value.durationUnit as DurationUnit) {
    case "days": endExclusive = new Date(start.getTime() + amount * 86_400_000); break;
    case "weeks": endExclusive = new Date(start.getTime() + amount * 7 * 86_400_000); break;
    case "months": endExclusive = addCalendarMonths(start, amount); break;
    case "years": endExclusive = addCalendarYears(start, amount); break;
  }
  const days = Math.round((endExclusive.getTime() - start.getTime()) / 86_400_000);
  if (days < 1 || days > MAX_CAMPAIGN_DAYS) return { ok: false, error: "The requested campaign must cover between 1 and 3,660 calendar days." };

  const niche = typeof value.niche === "string" && value.niche.trim() ? value.niche.trim() : DEFAULT_NICHE;
  const nicheWasAutoSelected = !(typeof value.niche === "string" && value.niche.trim());
  let platforms: CampaignPlatform[] = [...DEFAULT_CAMPAIGN_PLATFORMS];
  if (Array.isArray(value.platforms)) {
    if (value.platforms.length === 0 || value.platforms.some((item) => typeof item !== "string" || !PLATFORM_SET.has(item))) {
      return { ok: false, error: "Choose one or more supported platforms: Facebook, TikTok, Threads, Instagram." };
    }
    if (new Set(value.platforms).size !== value.platforms.length) {
      return { ok: false, error: "Each platform may be selected only once." };
    }
    platforms = [...value.platforms] as CampaignPlatform[];
  }

  return {
    ok: true,
    plan: {
      duration: { value: amount, unit: value.durationUnit as DurationUnit },
      niche, nicheWasAutoSelected, startDate: isoDate(start),
      endDateInclusive: isoDate(new Date(endExclusive.getTime() - 86_400_000)),
      days, videosPerDay: 3, totalVideos: days * 3,
      dailyPostingTimes: [...DEFAULT_TIMES], timeZone, platforms,
      publishingEnabled: false, mediaGenerationEnabled: false,
      note: "Planning preview only: no videos are generated, accounts connected, posts published, money spent, or files deleted. Confirm account access, schedule, and generation budget before execution."
    }
  };
}
