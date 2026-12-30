export type ApprovalStatus = "pending" | "approved" | "revoked" | "expired";
export type ApprovalPlatform = "facebook" | "tiktok" | "threads" | "instagram";
export interface CampaignApprovalPlan {
  campaignId: string; revision: string; startDate: string; endDateInclusive: string;
  timeZone: string; niche: string; nicheWasAutoSelected?: boolean; videosPerDay: number; totalVideos: number;
  postingTimes: string[]; platforms: ApprovalPlatform[];
  accounts: Array<{ platform: ApprovalPlatform; accountId: string }>;
  provider: string; modelId: string; catalogRevision: string;
  estimatedCostUsd: number; maxSpendUsd: number;
}
export interface AuthorizedSocialAccount {
  platform: ApprovalPlatform; accountId: string; ownerId: string;
  active: boolean; grantedScopes: string[];
}
export interface CampaignApproval {
  ownerId: string; planSnapshot: string; planDigest: string; status: ApprovalStatus;
  approvedAt?: string; expiresAt: string; approvedBy?: string;
}
export interface ApprovalCheck {
  ok: boolean; reason: string; planSnapshot?: string; planDigest?: string;
}

const PLAN_KEYS = ["campaignId","revision","startDate","endDateInclusive","timeZone","niche","nicheWasAutoSelected","videosPerDay","totalVideos","postingTimes","platforms","accounts","provider","modelId","catalogRevision","estimatedCostUsd","maxSpendUsd"];
const TARGET_KEYS = ["platform","accountId"];
const ACCOUNT_KEYS = ["platform","accountId","ownerId","active","grantedScopes"];
const APPROVAL_KEYS = ["ownerId","planSnapshot","planDigest","status","approvedAt","expiresAt","approvedBy"];
const INPUT_KEYS = ["ownerId","actorId","plan","approval","accounts","now"];
function hasOnlyDataKeys(value: unknown, allowed: string[]): boolean {
  try {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) return false;
    return Reflect.ownKeys(value).every(key => {
      if (typeof key !== "string" || !allowed.includes(key)) return false;
      const d = Object.getOwnPropertyDescriptor(value, key);
      return !!d && d.enumerable === true && Object.prototype.hasOwnProperty.call(d, "value");
    });
  } catch { return false; }
}
function isSafeDenseArray(value: unknown): value is unknown[] {
  try {
    if (!Array.isArray(value)) return false;
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== "string" || (key !== "length" && !/^(0|[1-9]\d*)$/.test(key)))) return false;
    if (keys.length !== value.length + 1) return false;
    for (let i=0;i<value.length;i++) {
      const d=Object.getOwnPropertyDescriptor(value,String(i));
      if (!d || d.enumerable !== true || !Object.prototype.hasOwnProperty.call(d,"value")) return false;
    }
    return true;
  } catch { return false; }
}
function isSafeApprovalInput(input: unknown): boolean {
  if (!hasOnlyDataKeys(input, INPUT_KEYS)) return false;
  const v=input as Record<string,unknown>;
  if (!hasOnlyDataKeys(v.plan,PLAN_KEYS) || !isSafeDenseArray(v.accounts)) return false;
  const p=v.plan as Record<string,unknown>;
  if (!isSafeDenseArray(p.postingTimes) || !isSafeDenseArray(p.platforms) || !isSafeDenseArray(p.accounts)) return false;
  if (!(p.accounts as unknown[]).every(a=>hasOnlyDataKeys(a,TARGET_KEYS))) return false;
  if (!(v.accounts as unknown[]).every(a=>hasOnlyDataKeys(a,ACCOUNT_KEYS))) return false;
  for (const a of v.accounts as Record<string,unknown>[]) if (!isSafeDenseArray(a.grantedScopes)) return false;
  if (v.approval !== undefined && v.approval !== null && !hasOnlyDataKeys(v.approval,APPROVAL_KEYS)) return false;
  return true;
}

function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  const obj = value as Record<string, unknown>;
  return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + stable(obj[k])).join(",") + "}";
}
function isSafeCampaignApprovalPlan(value: unknown): value is CampaignApprovalPlan {
  if (!hasOnlyDataKeys(value, PLAN_KEYS)) return false;
  const plan = value as Record<string, unknown>;
  if (!isSafeDenseArray(plan.postingTimes) || !isSafeDenseArray(plan.platforms) ||
      !isSafeDenseArray(plan.accounts)) return false;
  return (plan.accounts as unknown[]).every(account =>
    hasOnlyDataKeys(account, TARGET_KEYS) &&
    Object.prototype.hasOwnProperty.call(account, "platform") &&
    Object.prototype.hasOwnProperty.call(account, "accountId"));
}

export function canonicalCampaignApprovalSnapshot(plan: CampaignApprovalPlan): string {
  if (!isSafeCampaignApprovalPlan(plan))
    throw new TypeError("Campaign approval plan must contain only safe, enumerable data properties and dense arrays.");
  if (plan.nicheWasAutoSelected !== undefined && typeof plan.nicheWasAutoSelected !== "boolean")
    throw new TypeError("Campaign automatic-niche selection flag must be a boolean.");
  const normalized = {
    campaignId: plan.campaignId, revision: plan.revision, startDate: plan.startDate,
    endDateInclusive: plan.endDateInclusive, timeZone: plan.timeZone, niche: plan.niche, nicheWasAutoSelected: plan.nicheWasAutoSelected ?? false,
    videosPerDay: plan.videosPerDay, totalVideos: plan.totalVideos,
    postingTimes: [...plan.postingTimes], platforms: [...plan.platforms].sort(),
    accounts: plan.accounts.map(a => ({ platform: a.platform, accountId: a.accountId }))
      .sort((a,b) => a.platform.localeCompare(b.platform) || a.accountId.localeCompare(b.accountId)),
    provider: plan.provider, modelId: plan.modelId, catalogRevision: plan.catalogRevision,
    estimatedCostUsd: plan.estimatedCostUsd, maxSpendUsd: plan.maxSpendUsd
  };
  return stable(normalized);
}
export async function digestCampaignApprovalSnapshot(snapshot: string): Promise<string> {
  const bytes = new TextEncoder().encode(snapshot);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
}
const REQUIRED_SCOPES: Record<ApprovalPlatform,string[]> = {
  facebook: ["pages_manage_posts"], tiktok: ["video.publish"],
  threads: ["threads_content_publish"], instagram: ["instagram_content_publish"]
};
export async function validateCampaignApproval(input: {
  ownerId: string; actorId: string; plan: CampaignApprovalPlan;
  approval?: CampaignApproval; accounts: AuthorizedSocialAccount[]; now?: number;
}): Promise<ApprovalCheck> {
  const reject = (reason: string): ApprovalCheck => ({ ok:false, reason });
  if (!isSafeApprovalInput(input)) return reject("Campaign approval input contains malformed, hidden, accessor-backed, or unsupported data.");
  const { ownerId, actorId, plan, approval } = input;
  if (typeof ownerId !== "string" || !ownerId || typeof actorId !== "string" || !actorId || ownerId !== actorId)
    return reject("Authenticated actor does not own this campaign.");
  if (!plan || typeof plan !== "object" || Array.isArray(plan))
    return reject("Campaign plan is malformed.");
  if (plan.nicheWasAutoSelected !== undefined && typeof plan.nicheWasAutoSelected !== "boolean")
    return reject("Campaign automatic-niche selection flag must be a boolean.");
  const allowedPlatforms = new Set<ApprovalPlatform>(["facebook", "tiktok", "threads", "instagram"]);
  if (typeof plan.campaignId !== "string" || !plan.campaignId.trim() ||
      plan.campaignId.length > 128 || /[\u0000-\u001f\u007f:]/.test(plan.campaignId) ||
      typeof plan.revision !== "string" || !plan.revision.trim() ||
      !["fal.ai","Runway","Replicate"].includes(plan.provider) ||
      typeof plan.modelId !== "string" || !plan.modelId.trim() ||
      typeof plan.catalogRevision !== "string" || !plan.catalogRevision.trim())
    return reject("Campaign identity and selected provider/model revision are required.");
  if (typeof plan.startDate !== "string" || typeof plan.endDateInclusive !== "string" ||
      typeof plan.timeZone !== "string" || typeof plan.niche !== "string" ||
      !Array.isArray(plan.postingTimes) || !Array.isArray(plan.platforms) ||
      !Array.isArray(plan.accounts) || !Array.isArray(input.accounts))
    return reject("Campaign schedule, niche, platform, or account data is malformed.");
  if (plan.platforms.some(platform => !allowedPlatforms.has(platform)) ||
      plan.accounts.some(account => !account || typeof account !== "object" ||
        !allowedPlatforms.has(account.platform) || typeof account.accountId !== "string" || !account.accountId.trim()))
    return reject("Campaign contains an unsupported platform or malformed target account.");
  const start = Date.parse(plan.startDate + "T00:00:00Z");
  const end = Date.parse(plan.endDateInclusive + "T00:00:00Z");
  const validDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!validDate(plan.startDate) || !validDate(plan.endDateInclusive) ||
      !Number.isFinite(start) || !Number.isFinite(end) || end < start || !plan.niche.trim()) return reject("Campaign dates must be valid and ordered, and niche must not be empty.");
  try { new Intl.DateTimeFormat("en-US", { timeZone: plan.timeZone }).format(new Date()); }
  catch { return reject("Campaign timezone must be a valid IANA timezone."); }
  if (!Number.isFinite(plan.estimatedCostUsd) || plan.estimatedCostUsd < 0 ||
      !Number.isFinite(plan.maxSpendUsd) || plan.maxSpendUsd < 0 || plan.estimatedCostUsd > plan.maxSpendUsd)
    return reject("The supplied cost estimate must fit within the campaign spending ceiling.");
  const dayCount = Math.floor((end - start) / 86400000) + 1;
  if (!Number.isInteger(plan.videosPerDay) || plan.videosPerDay !== 3 ||
      !Number.isInteger(plan.totalVideos) || plan.totalVideos !== dayCount * plan.videosPerDay ||
      plan.postingTimes.length !== 3 || plan.postingTimes.some(t => typeof t !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ||
      new Set(plan.postingTimes).size !== plan.postingTimes.length ||
      !plan.platforms.length || !plan.accounts.length || new Set(plan.platforms).size !== plan.platforms.length)
    return reject("Complete three-videos-per-day volume, valid posting times, unique platforms, and authorized accounts are required.");
  const selectedPlatforms = new Set(plan.platforms);
  const accountKeys = new Set<string>();
  const accountPlatforms = new Set<ApprovalPlatform>();
  for (const selected of plan.accounts) {
    const key = selected.platform + ":" + selected.accountId;
    if (accountKeys.has(key)) return reject("Duplicate target social account.");
    accountKeys.add(key);
    if (accountPlatforms.has(selected.platform)) return reject("Only one target account per selected platform is allowed.");
    accountPlatforms.add(selected.platform);
    if (!selectedPlatforms.has(selected.platform)) return reject("Target account platform is not selected in the campaign.");
    const matchingAccounts = input.accounts.filter(a => a && typeof a === "object" &&
      a.accountId === selected.accountId && a.platform === selected.platform && a.ownerId === ownerId);
    if (matchingAccounts.length !== 1) return reject("A selected social account must resolve to exactly one owner-scoped authorization record.");
    const account = matchingAccounts[0];
    if (!account.active) return reject("A selected social account is not owned by this user or is inactive.");
    if (!Array.isArray(account.grantedScopes) || account.grantedScopes.some(scope => typeof scope !== "string") ||
        REQUIRED_SCOPES[selected.platform].some(scope => !account.grantedScopes.includes(scope)))
      return reject("A selected social account is missing required publishing permissions.");
  }
  for (const platform of selectedPlatforms) {
    if (!plan.accounts.some(a => a.platform === platform)) return reject("Every selected platform must have an explicitly authorized target account.");
  }
  const snapshot = canonicalCampaignApprovalSnapshot(plan);
  const digest = await digestCampaignApprovalSnapshot(snapshot);
  if (!approval) return { ok:false, reason:"Campaign has not been approved.", planSnapshot:snapshot, planDigest:digest };
  if (typeof approval !== "object" || Array.isArray(approval)) return reject("Campaign approval record is malformed.");
  if (approval.ownerId !== ownerId) return reject("Approval belongs to a different owner.");
  if (approval.status !== "approved") return reject("Approval is not currently active.");
  const now = input.now ?? Date.now();
  if (!Number.isFinite(now)) return reject("Approval validation clock is invalid.");
  const approvedAt = typeof approval.approvedAt === "string" ? Date.parse(approval.approvedAt) : Number.NaN;
  const expiry = typeof approval.expiresAt === "string" ? Date.parse(approval.expiresAt) : Number.NaN;
  if (approval.approvedBy !== ownerId || !Number.isFinite(approvedAt) || approvedAt > now)
    return reject("Approval is missing a valid owner confirmation record.");
  if (!Number.isFinite(expiry) || expiry <= now || expiry <= approvedAt)
    return reject("Campaign approval has expired or has an invalid expiry window.");
  if (approval.planDigest !== digest || approval.planSnapshot !== snapshot) return reject("Campaign plan changed after approval; a new approval is required.");
  return { ok:true, reason:"Exact campaign plan, provider, schedule, account permissions, and spending ceiling are approved.", planSnapshot:snapshot, planDigest:digest };
}
