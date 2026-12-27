export const IMPROVEMENT_STATUSES = ["draft","approved","testing","retained","rejected","rolled_back"] as const;
export type ImprovementStatus = typeof IMPROVEMENT_STATUSES[number];
export interface ImprovementProposal {
  proposalId: string; title: string; weakness: string; proposedChange: string;
  acceptanceCriteria: string; testEvidence: string | null; status: ImprovementStatus;
  createdAt: string; updatedAt: string;
}
const transitions: Record<ImprovementStatus, ImprovementStatus[]> = {
  draft:["approved","rejected"], approved:["testing","rejected"], testing:["retained","rolled_back"],
  retained:["rolled_back"], rejected:[], rolled_back:[]
};
export function validateImprovementProposal(input: Record<string, unknown>): {
  title:string; weakness:string; proposedChange:string; acceptanceCriteria:string
} {
  const fields = ["title","weakness","proposedChange","acceptanceCriteria"] as const;
  const limits = {title:120,weakness:1000,proposedChange:2000,acceptanceCriteria:1000};
  const result = {} as Record<string,string>;
  for (const field of fields) {
    const value = typeof input[field] === "string" ? input[field].trim() : "";
    if (!value || value.length > limits[field]) throw new Error(`Invalid ${field}: required, maximum ${limits[field]} characters.`);
    result[field] = value;
  }
  return result as {title:string;weakness:string;proposedChange:string;acceptanceCriteria:string};
}
export function validateImprovementTransition(current: ImprovementStatus, next: unknown, evidence?: unknown): {
  status: ImprovementStatus; testEvidence: string | null
} {
  if (!IMPROVEMENT_STATUSES.includes(current) || typeof next !== "string" ||
      !IMPROVEMENT_STATUSES.includes(next as ImprovementStatus) ||
      !transitions[current].includes(next as ImprovementStatus)) throw new Error("This improvement-cycle transition is not allowed.");
  const status = next as ImprovementStatus;
  if ((status === "retained" || status === "rolled_back") && current !== "testing") {
    throw new Error("A proposal must complete testing before a retain or rollback decision.");
  }
  if (status === "testing" && current !== "approved") throw new Error("Only an approved proposal can enter testing.");
  if (status === "retained" || status === "rolled_back") {
    const text = typeof evidence === "string" ? evidence.trim() : "";
    if (!text || text.length > 2000) throw new Error("Record test evidence (1–2,000 characters) before the final decision.");
    return {status,testEvidence:text};
  }
  if (evidence !== undefined && evidence !== null) throw new Error("Test evidence can only be recorded with a final testing decision.");
  return {status,testEvidence:null};
}
export async function listImprovementProposals(db: D1Database, ownerId: string): Promise<ImprovementProposal[]> {
  const rows = await db.prepare("SELECT proposal_id,title,weakness,proposed_change,acceptance_criteria,test_evidence,status,created_at,updated_at FROM agent_improvement_proposals WHERE owner_id = ? ORDER BY updated_at DESC LIMIT 50")
    .bind(ownerId).all<Record<string,unknown>>();
  return (rows.results || []).map(row => ({
    proposalId:String(row.proposal_id),title:String(row.title),weakness:String(row.weakness),
    proposedChange:String(row.proposed_change),acceptanceCriteria:String(row.acceptance_criteria),
    testEvidence:row.test_evidence === null ? null : String(row.test_evidence),
    status:IMPROVEMENT_STATUSES.includes(String(row.status) as ImprovementStatus) ? String(row.status) as ImprovementStatus : "draft",
    createdAt:String(row.created_at),updatedAt:String(row.updated_at)
  }));
}
