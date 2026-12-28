import type { Env } from "./types";
import { requireSessionOwner } from "./auth";

type Body = Record<string, unknown>;
const providers = new Set(["binance", "bybit", "coinsph"]);
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});
async function owner(request: Request, env: Env): Promise<string | Response> {
  const url = new URL(request.url);
  if (url.protocol !== "https:" || request.headers.get("origin") !== url.origin) return json({ error: "Same-origin HTTPS request required." }, 403);
  const result = await requireSessionOwner(request, env);
  return result instanceof Response ? result : result.ownerId;
}
async function body(request: Request): Promise<Body | null> {
  const raw = await request.text();
  if (raw.length > 8192) return null;
  try { const value = JSON.parse(raw); return value && typeof value === "object" && !Array.isArray(value) ? value as Body : null; } catch { return null; }
}
function audit(db: D1Database, id: string, ownerId: string, event: string, detail: unknown, at: string) {
  return db.prepare("INSERT INTO scheduled_trade_audit (audit_id,instruction_id,owner_id,event,detail_json,occurred_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), id, ownerId, event, JSON.stringify(detail).slice(0, 2000), at);
}
export type ValidatedScheduledTrade = {
  connectionId: string; symbol: string; side: "buy" | "sell";
  maxQuoteAmount: number; maxQuantity: number | null; limitPrice: number;
  maxSlippageBps: number; scheduledAt: string; expiresAt: string;
};
export function validateScheduledTradeInput(value: Body, nowMs = Date.now()): { ok: true; value: ValidatedScheduledTrade } | { ok: false; error: string } {
  const connectionId = typeof value.connectionId === "string" ? value.connectionId.trim() : "";
  const symbol = typeof value.symbol === "string" ? value.symbol.trim().toUpperCase() : "";
  const side = value.side;
  const quote = value.maxQuoteAmount, qty = value.maxQuantity, limit = value.limitPrice, slip = value.maxSlippageBps;
  const scheduled = typeof value.scheduledAt === "string" ? Date.parse(value.scheduledAt) : NaN;
  const expiry = typeof value.expiresAt === "string" ? Date.parse(value.expiresAt) : NaN;
  if (!connectionId || connectionId.length > 128 || !/^[A-Z0-9]{5,24}$/.test(symbol) ||
    (side !== "buy" && side !== "sell") ||
    typeof quote !== "number" || !Number.isFinite(quote) || quote <= 0 || quote > 1_000_000 ||
    (qty !== undefined && (typeof qty !== "number" || !Number.isFinite(qty) || qty <= 0 || qty > 1e9)) ||
    typeof limit !== "number" || !Number.isFinite(limit) || limit <= 0 ||
    typeof slip !== "number" || !Number.isInteger(slip) || slip < 0 || slip > 100 ||
    !Number.isFinite(scheduled) || !Number.isFinite(expiry) || scheduled < nowMs + 60_000 ||
    expiry <= scheduled || expiry - scheduled > 7 * 86400_000) {
    return { ok: false, error: "Specify a connected account, valid asset, buy/sell, maximum spend, optional quantity, limit price, slippage up to 100 bps, a schedule at least 60 seconds ahead, and expiry within seven days." };
  }
  return { ok: true, value: {
    connectionId, symbol, side, maxQuoteAmount: quote, maxQuantity: qty === undefined ? null : qty,
    limitPrice: limit, maxSlippageBps: slip, scheduledAt: new Date(scheduled).toISOString(), expiresAt: new Date(expiry).toISOString()
  }};
}
export async function handleScheduledTradeRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/scheduled-trades")) return json({ error: "Not found." }, 404);
  if (!env.MEDIA_DB) return json({ error: "Trading schedule storage is not configured." }, 503);
  const ownerId = await owner(request, env);
  if (ownerId instanceof Response) return ownerId;
  if (url.pathname === "/api/scheduled-trades" && request.method === "GET") {
    const rows = await env.MEDIA_DB.prepare("SELECT instruction_id,connection_id,provider,account_id,symbol,side,max_quote_amount,max_quantity,limit_price,max_slippage_bps,scheduled_at,expires_at,status,last_result,created_at,updated_at FROM scheduled_trade_instructions WHERE owner_id=? ORDER BY scheduled_at DESC LIMIT 100").bind(ownerId).all();
    return json({ instructions: rows.results || [], liveExecutionEnabled: false, note: "Schedules are stored and auditable. Live order execution remains disabled until a provider-specific order adapter and its security tests are approved and deployed." });
  }
  if (url.pathname === "/api/scheduled-trades" && request.method === "POST") {
    const value = await body(request); if (!value) return json({ error: "A valid JSON object under 8 KB is required." }, 400);
    const validated = validateScheduledTradeInput(value);
    if (!validated.ok) return json({ error: validated.error }, 400);
    const { connectionId, symbol, side, maxQuoteAmount: quote, maxQuantity: qty, limitPrice: limit,
      maxSlippageBps: slip, scheduledAt, expiresAt } = validated.value;
    const account = await env.MEDIA_DB.prepare("SELECT provider,account_id,status FROM connected_accounts WHERE connection_id=? AND owner_id=? LIMIT 1").bind(connectionId, ownerId).first<{provider:string;account_id:string;status:string}>();
    if (!account || account.status !== "connected" || !providers.has(account.provider)) return json({ error: "A verified supported exchange connection is required." }, 409);
    const id = crypto.randomUUID(), now = new Date().toISOString();
    await env.MEDIA_DB.prepare("INSERT INTO scheduled_trade_instructions (instruction_id,owner_id,connection_id,provider,account_id,symbol,side,max_quote_amount,max_quantity,limit_price,max_slippage_bps,scheduled_at,expires_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'pending_approval',?,?)")
      .bind(id,ownerId,connectionId,account.provider,account.account_id,symbol,side,quote,qty ?? null,limit,slip,scheduledAt,expiresAt,now,now).run();
    await audit(env.MEDIA_DB,id,ownerId,"created_pending_approval",{symbol,side,maxQuoteAmount:quote,maxQuantity:qty ?? null,limitPrice:limit,maxSlippageBps:slip,scheduledAt,expiresAt},now).run();
    return json({ instruction: { instructionId:id, provider:account.provider, accountId:account.account_id, symbol, side, maxQuoteAmount:quote, maxQuantity:qty ?? null, limitPrice:limit, maxSlippageBps:slip, scheduledAt, expiresAt, status:"pending_approval" }, requiresExplicitApproval:true, liveExecutionEnabled:false },201);
  }
  const match = url.pathname.match(/^\/api\/scheduled-trades\/([0-9a-f-]{36})\/(approve|pause|cancel)$/i);
  if (match && request.method === "POST") {
    const [,id,action] = match, now = new Date().toISOString();
    const row = await env.MEDIA_DB.prepare("SELECT status,expires_at FROM scheduled_trade_instructions WHERE instruction_id=? AND owner_id=?").bind(id,ownerId).first<{status:string;expires_at:string}>();
    if (!row) return json({ error:"Schedule not found." },404);
    if (action === "approve") {
      if (row.status !== "pending_approval" || Date.parse(row.expires_at) <= Date.now()) return json({error:"Only a pending, unexpired instruction can be approved."},409);
      const changed = await env.MEDIA_DB.prepare("UPDATE scheduled_trade_instructions SET status='approved',approved_at=?,updated_at=? WHERE instruction_id=? AND owner_id=? AND status='pending_approval' AND expires_at>?").bind(now,now,id,ownerId,now).run();
      if (!changed.meta.changes) return json({error:"This schedule was changed or expired. Refresh its status before approving."},409);
      await audit(env.MEDIA_DB,id,ownerId,"owner_approved_bounded_schedule",{approvedAt:now,executionMode:"disabled_until_provider_order_adapter"},now).run();
      return json({approved:true,instructionId:id,liveExecutionEnabled:false,note:"Your bounded schedule is approved and saved. It will not submit a real order until a reviewed provider order adapter is enabled."});
    }
    const status = action === "pause" ? "paused" : "cancelled";
    const result = await env.MEDIA_DB.prepare("UPDATE scheduled_trade_instructions SET status=?,updated_at=? WHERE instruction_id=? AND owner_id=? AND status IN ('pending_approval','approved','paused')").bind(status,now,id,ownerId).run();
    if (!result.meta.changes) return json({error:"Schedule cannot be changed in its current state."},409);
    await audit(env.MEDIA_DB,id,ownerId,status,{},now).run();
    return json({[action === "pause" ? "paused" : "cancelled"]:true,instructionId:id});
  }
  return json({error:"Scheduled trade route not found."},404);
}

/** Cron runs in the cloud while the phone is offline. This fail-closed dispatcher never
 * submits orders: it records due schedules as blocked until a reviewed provider adapter exists. */
export async function processDueScheduledTrades(env: Env, now = new Date()): Promise<{ examined:number; blocked:number }> {
  if (!env.MEDIA_DB) return {examined:0,blocked:0};
  const stamp = now.toISOString();
  const due = await env.MEDIA_DB.prepare("SELECT instruction_id,owner_id FROM scheduled_trade_instructions WHERE status='approved' AND scheduled_at<=? AND expires_at>? ORDER BY scheduled_at LIMIT 50").bind(stamp,stamp).all<{instruction_id:string;owner_id:string}>();
  let blocked = 0;
  for (const row of due.results || []) {
    const result = await env.MEDIA_DB.prepare("UPDATE scheduled_trade_instructions SET status='paused',last_result='Execution blocked: provider-specific live order adapter is not enabled.',updated_at=? WHERE instruction_id=? AND owner_id=? AND status='approved'").bind(stamp,row.instruction_id,row.owner_id).run();
    if (result.meta.changes) {
      blocked++;
      await audit(env.MEDIA_DB,row.instruction_id,row.owner_id,"execution_blocked_no_live_adapter",{at:stamp},stamp).run();
    }
  }
  const expired = await env.MEDIA_DB.prepare("SELECT 1 AS candidate FROM scheduled_trade_instructions WHERE status IN ('approved','pending_approval') AND expires_at<=? LIMIT 1")
    .bind(stamp).first<{ candidate: number }>();
  if (expired) {
    await env.MEDIA_DB.prepare("UPDATE scheduled_trade_instructions SET status='skipped',last_result='Schedule expired before execution.',updated_at=? WHERE status IN ('approved','pending_approval') AND expires_at<=?").bind(stamp,stamp).run();
  }
  return {examined:(due.results || []).length,blocked};
}
