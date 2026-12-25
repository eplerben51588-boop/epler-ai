export type ApprovalStatus = "pending" | "approved" | "revoked" | "expired";
export type ApprovalPlatform = "facebook" | "tiktok" | "threads" | "instagram";
export interface CampaignApprovalPlan {
  campaignId: string; revision: string; startDate: string; endDateInclusive: string;
  timeZone: string; niche: string; videosPerDay: number; totalVideos: number;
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
function stable(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  const obj = value as Record<string, unknown>;
  return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + stable(obj[k])).join(",") + "}";
}
export function canonicalCampaignApprovalSnapshot(plan: CampaignApprovalPlan): string {
  const normalized = {
    campaignId: plan.campaignId, revision: plan.revision, startDate: plan.startDate,
    endDateInclusive: plan.endDateInclusive, timeZone: plan.timeZone, niche: plan.niche,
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
  const { ownerId, actorId, plan, approval } = input;
  const reject = (reason: string): ApprovalCheck => ({ ok:false, reason });
  if (!ownerId || !actorId || ownerId !== actorId) return reject("Authenticated actor does not own this campaign.");
  if (!plan.campaignId || !plan.revision || !plan.provider || !plan.modelId || !plan.catalogRevision) return reject("Campaign identity and selected provider/model revision are required.");
  if (!Number.isFinite(plan.estimatedCostUsd) || plan.estimatedCostUsd < 0 ||
      !Number.isFinite(plan.maxSpendUsd) || plan.maxSpendUsd < 0 || plan.estimatedCostUsd > plan.maxSpendUsd)
    return reject("Verified estimated cost must fit within the campaign spending ceiling.");
  if (!Number.isInteger(plan.videosPerDay) || plan.videosPerDay < 1 ||
      !Number.isInteger(plan.totalVideos) || plan.totalVideos < 1 ||
      !plan.postingTimes.length || !plan.platforms.length || !plan.accounts.length)
    return reject("Complete video volume, schedule, platforms, and authorized accounts are required.");
  const selectedPlatforms = new Set(plan.platforms);
  const accountKeys = new Set<string>();
  for (const selected of plan.accounts) {
    const key = selected.platform + ":" + selected.accountId;
    if (accountKeys.has(key)) return reject("Duplicate target social account.");
    accountKeys.add(key);
    if (!selectedPlatforms.has(selected.platform)) return reject("Target account platform is not selected in the campaign.");
    const account = input.accounts.find(a => a.accountId === selected.accountId && a.platform === selected.platform && a.ownerId === ownerId);
    if (!account || !account.active) return reject("A selected social account is not owned by this user or is inactive.");
    if (REQUIRED_SCOPES[selected.platform].some(scope => !account.grantedScopes.includes(scope)))
      return reject("A selected social account is missing required publishing permissions.");
  }
  for (const platform of selectedPlatforms) {
    if (!plan.accounts.some(a => a.platform === platform)) return reject("Every selected platform must have an explicitly authorized target account.");
  }
  const snapshot = canonicalCampaignApprovalSnapshot(plan);
  const digest = await digestCampaignApprovalSnapshot(snapshot);
  if (!approval) return { ok:false, reason:"Campaign has not been approved.", planSnapshot:snapshot, planDigest:digest };
  if (approval.ownerId !== ownerId) return reject("Approval belongs to a different owner.");
  if (approval.status !== "approved") return reject("Approval is not currently active.");
  const now = input.now ?? Date.now();
  const expiry = Date.parse(approval.expiresAt);
  if (!Number.isFinite(expiry) || expiry <= now) return reject("Campaign approval has expired.");
  if (approval.planDigest !== digest || approval.planSnapshot !== snapshot) return reject("Campaign plan changed after approval; a new approval is required.");
  return { ok:true, reason:"Exact campaign plan, provider, schedule, account permissions, and spending ceiling are approved.", planSnapshot:snapshot, planDigest:digest };
}
