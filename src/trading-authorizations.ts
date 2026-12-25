import type { Env } from "./types";
import { requireSessionOwner } from "./auth";

type Obj = Record<string, unknown>;
type Credentials = { apiKey: string; apiSecret: string };
const MAX_BODY = 8 * 1024;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer"
  }});
}
function encode(bytes: Uint8Array): string {
  let raw = ""; for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decode(value: string): Uint8Array {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function encrypt(env: Env, value: Credentials): Promise<string> {
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Credential encryption is not configured.");
  const raw = decode(env.OAUTH_TOKEN_ENCRYPTION_KEY);
  if (raw.length !== 32) throw new Error("Credential encryption key must be 32 bytes.");
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value)));
  return encode(iv) + "." + encode(new Uint8Array(encrypted));
}
async function sign(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
async function providerKeyInfo(credentials: Credentials): Promise<Obj> {
  const timestamp = String(Date.now()), recvWindow = "5000";
  const signature = await sign(credentials.apiSecret, timestamp + credentials.apiKey + recvWindow);
  const response = await fetch("https://api.bybit.com/v5/user/query-api", {
    method: "GET", headers: {
      "X-BAPI-API-KEY": credentials.apiKey, "X-BAPI-TIMESTAMP": timestamp,
      "X-BAPI-RECV-WINDOW": recvWindow, "X-BAPI-SIGN": signature, accept: "application/json"
    }, signal: AbortSignal.timeout(10000), redirect: "error"
  });
  const declared = Number(response.headers.get("content-length") || "0");
  if (declared > 64 * 1024 || !response.body) throw new Error("Provider response was invalid.");
  const reader = response.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 64 * 1024) { await reader.cancel(); throw new Error("Provider response was too large."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const data: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
  if (!response.ok || !data || typeof data !== "object" || Array.isArray(data)) throw new Error("Bybit API key verification failed.");
  const result = data as Obj;
  if (result.retCode !== 0 || !result.result || typeof result.result !== "object" || Array.isArray(result.result)) {
    throw new Error("Bybit API key verification failed.");
  }
  return result.result as Obj;
}
function permissionArray(permissions: Obj, name: string): string[] {
  const value = permissions[name];
  if (!Array.isArray(value) || value.some(x => typeof x !== "string")) throw new Error("Bybit permission response is incomplete; refusing this key.");
  return value as string[];
}
export function assertBybitSpotTradeOnly(info: Obj, submittedApiKey: string): string {
  if (info.apiKey !== submittedApiKey || info.readOnly !== 0 ||
      (typeof info.userID !== "string" && typeof info.userID !== "number")) {
    throw new Error("The key identity or read/write status could not be verified.");
  }
  if (!info.permissions || typeof info.permissions !== "object" || Array.isArray(info.permissions)) {
    throw new Error("Bybit did not return a complete permission list.");
  }
  const permissions = info.permissions as Obj;
  const categories = ["ContractTrade", "Wallet", "Options", "Derivatives", "Exchange", "Earn", "FiatP2P",
    "FiatBitPay", "FiatConvertBroker", "BitCard", "ByXPost", "Affiliate", "BlockTrade", "NFT",
    "CopyTrading", "Compliance", "FiatGlobalPay"];
  if (JSON.stringify(permissionArray(permissions, "Spot")) !== JSON.stringify(["SpotTrade"])) {
    throw new Error("The key must have SpotTrade permission only for the Spot category.");
  }
  for (const category of categories) {
    if (permissionArray(permissions, category).length !== 0) {
      throw new Error("This key has additional wallet, transfer, withdrawal, derivatives, or other permissions. Create a dedicated Spot-only key.");
    }
  }
  return String(info.userID);
}
export function validateTradeAuthorizationLimits(value: Obj, nowMs = Date.now()):
  { ok: true; maxOrderQuote: number; maxDailyQuote: number; maxSlippageBps: number; expiresAt: string } |
  { ok: false; error: string } {
  const order = value.maxOrderQuote, daily = value.maxDailyQuote, slip = value.maxSlippageBps;
  const expiry = typeof value.expiresAt === "string" ? Date.parse(value.expiresAt) : NaN;
  if (typeof order !== "number" || !Number.isFinite(order) || order <= 0 || order > 100_000 ||
      typeof daily !== "number" || !Number.isFinite(daily) || daily < order || daily > 250_000 ||
      typeof slip !== "number" || !Number.isInteger(slip) || slip < 0 || slip > 100 ||
      !Number.isFinite(expiry) || expiry <= nowMs || expiry - nowMs > 30 * 86400_000) {
    return { ok: false, error: "Set a positive per-order limit, a daily limit at least as large, slippage up to 100 bps, and an expiry within 30 days." };
  }
  return { ok: true, maxOrderQuote: order, maxDailyQuote: daily, maxSlippageBps: slip, expiresAt: new Date(expiry).toISOString() };
}
async function body(request: Request): Promise<Obj | Response> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (declared > MAX_BODY || !request.body) return json({ error: "A JSON body up to 8 KB is required." }, declared > MAX_BODY ? 413 : 400);
  const reader = request.body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); return json({ error: "Request is too large." }, 413); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json({ error: "A JSON object is required." }, 400);
    return parsed as Obj;
  } catch { return json({ error: "A valid JSON object is required." }, 400); }
}
async function owner(request: Request, env: Env): Promise<string | Response> {
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  if (url.protocol !== "https:" || (request.method !== "GET" && origin !== url.origin) || (origin !== null && origin !== url.origin)) return json({ error: "Same-origin HTTPS request required." }, 403);
  const session = await requireSessionOwner(request, env);
  return session instanceof Response ? json({ error: "Sign in to EPLER AI first." }, session.status) : session.ownerId;
}
async function audit(db: D1Database, id: string, ownerId: string, event: string, detail: Obj, now: string): Promise<void> {
  await db.prepare("INSERT INTO trading_authorization_audit (audit_id,authorization_id,owner_id,event,detail_json,occurred_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), id, ownerId, event, JSON.stringify(detail), now).run();
}
export async function handleTradingAuthorizationRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/trading-authorizations")) return json({ error: "Not found." }, 404);
  if (!env.MEDIA_DB) return json({ error: "Trading authorization storage is not configured." }, 503);
  const ownerId = await owner(request, env);
  if (ownerId instanceof Response) return ownerId;
  if (url.pathname === "/api/trading-authorizations" && request.method === "GET") {
    const rows = await env.MEDIA_DB.prepare(
      "SELECT authorization_id,provider,account_id,max_order_quote,max_daily_quote,max_slippage_bps,status,permission_version,approved_at,expires_at,created_at,updated_at FROM trading_authorizations WHERE owner_id=? ORDER BY updated_at DESC LIMIT 50"
    ).bind(ownerId).all<Record<string, unknown>>();
    return json({ authorizations: (rows.results || []).map(row => ({
      authorizationId: row.authorization_id, provider: row.provider, accountId: row.account_id,
      maxOrderQuote: row.max_order_quote, maxDailyQuote: row.max_daily_quote,
      maxSlippageBps: row.max_slippage_bps, status: row.status,
      permissionVersion: row.permission_version, approvedAt: row.approved_at,
      expiresAt: row.expires_at, createdAt: row.created_at, updatedAt: row.updated_at,
      withdrawalsEnabled: false, transfersEnabled: false, liveExecutionEnabled: false
    })) })
  }
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) return json({ error: "Encrypted trading authorization storage is not configured." }, 503);
  if (url.pathname === "/api/trading-authorizations/bybit" && request.method === "POST") {
    const input = await body(request); if (input instanceof Response) return input;
    const apiKey = typeof input.apiKey === "string" ? input.apiKey.trim() : "";
    const apiSecret = typeof input.apiSecret === "string" ? input.apiSecret.trim() : "";
    if (apiKey.length < 8 || apiKey.length > 256 || apiSecret.length < 16 || apiSecret.length > 512 || /[\r\n]/.test(apiKey + apiSecret)) {
      return json({ error: "Provide a valid Bybit API key and secret. Never send them in chat." }, 400);
    }
    const limits = validateTradeAuthorizationLimits(input);
    if (!limits.ok) return json({ error: limits.error }, 400);
    try {
      const credentials = { apiKey, apiSecret };
      const verified = assertBybitSpotTradeOnly(await providerKeyInfo(credentials), apiKey);
      const connection = await env.MEDIA_DB.prepare(
        "SELECT connection_id,account_id FROM connected_accounts WHERE owner_id=? AND provider='bybit' AND account_id=? AND status='connected' LIMIT 1"
      ).bind(ownerId, verified).first<{ connection_id: string; account_id: string }>();
      if (!connection) return json({ error: "First connect this same Bybit account with a separate read-only key. The verified UID must match." }, 409);
      const encrypted = await encrypt(env, credentials);
      const now = new Date().toISOString();
      const existing = await env.MEDIA_DB.prepare("SELECT authorization_id,status FROM trading_authorizations WHERE owner_id=? AND connection_id=? LIMIT 1")
        .bind(ownerId, connection.connection_id).first<{ authorization_id: string; status: string }>();
      if (existing?.status === "active") return json({ error: "An active trading authorization already exists. Pause or revoke it before replacing its key." }, 409);
      const id = existing?.authorization_id || crypto.randomUUID();
      if (existing) {
        await env.MEDIA_DB.prepare(
          "UPDATE trading_authorizations SET account_id=?,encrypted_trade_credentials=?,max_order_quote=?,max_daily_quote=?,max_slippage_bps=?,status='pending_confirmation',permission_version=permission_version+1,approved_at=NULL,expires_at=?,updated_at=? WHERE authorization_id=? AND owner_id=?"
        ).bind(connection.account_id, encrypted, limits.maxOrderQuote, limits.maxDailyQuote, limits.maxSlippageBps, limits.expiresAt, now, existing.authorization_id, ownerId).run();
      } else {
        await env.MEDIA_DB.prepare(
          "INSERT INTO trading_authorizations (authorization_id,owner_id,connection_id,provider,account_id,encrypted_trade_credentials,allowed_actions_json,max_order_quote,max_daily_quote,max_slippage_bps,status,permission_version,approved_at,expires_at,created_at,updated_at) VALUES (?,?,?,'bybit',?,?,'[\"buy\",\"sell\"]',?,?,?,'pending_confirmation',1,NULL,?,?,?)"
        ).bind(id, ownerId, connection.connection_id, connection.account_id, encrypted, limits.maxOrderQuote, limits.maxDailyQuote, limits.maxSlippageBps, limits.expiresAt, now, now).run();
      }
      await audit(env.MEDIA_DB, id, ownerId, "spot_trade_key_verified_pending_owner_confirmation",
        { provider: "bybit", accountId: verified, permissions: ["SpotTrade"], withdrawals: false, transfers: false, maxOrderQuote: limits.maxOrderQuote,
          maxDailyQuote: limits.maxDailyQuote, maxSlippageBps: limits.maxSlippageBps, expiresAt: limits.expiresAt }, now);
      return json({ authorization: { authorizationId: id, provider: "bybit", accountId: verified, status: "pending_confirmation",
        maxOrderQuote: limits.maxOrderQuote, maxDailyQuote: limits.maxDailyQuote, maxSlippageBps: limits.maxSlippageBps, expiresAt: limits.expiresAt },
        liveExecutionEnabled: false, note: "Verified SpotTrade-only key encrypted. Review and confirm these exact limits separately. This does not enable order submission." }, 201);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      return json({ error: /permission|spot|withdraw|transfer|read\/write|identity|key/i.test(message) ? message :
        "Bybit could not verify the API key. Check the key, secret, API status, and account permissions." }, 422);
    }
  }
  const match = url.pathname.match(/^\/api\/trading-authorizations\/([0-9a-f-]{36})\/(confirm|pause|revoke)$/i);
  if (!match || request.method !== "POST") return json({ error: "Trading authorization route not found." }, 404);
  const [, id, action] = match;
  const row = await env.MEDIA_DB.prepare("SELECT status,expires_at FROM trading_authorizations WHERE authorization_id=? AND owner_id=? LIMIT 1")
    .bind(id, ownerId).first<{ status: string; expires_at: string }>();
  if (!row) return json({ error: "Trading authorization not found." }, 404);
  const now = new Date().toISOString();
  if (action === "confirm") {
    if (row.status !== "pending_confirmation" || row.expires_at <= now) return json({ error: "Authorization is no longer pending or has expired." }, 409);
    const changed = await env.MEDIA_DB.prepare("UPDATE trading_authorizations SET status='active',approved_at=?,updated_at=?,permission_version=permission_version+1 WHERE authorization_id=? AND owner_id=? AND status='pending_confirmation' AND expires_at>?")
      .bind(now, now, id, ownerId, now).run();
    if (!changed.meta.changes) return json({ error: "Authorization changed or expired. Refresh and review again." }, 409);
    await audit(env.MEDIA_DB, id, ownerId, "owner_confirmed_bounded_spot_trade_authorization", { liveExecutionEnabled: false }, now);
    return json({ confirmed: true, authorizationId: id, liveExecutionEnabled: false, note: "Bounded authorization is active but real order submission remains disabled until the provider adapter and execution safeguards are completed." });
  }
  if (action === "pause") {
    const changed = await env.MEDIA_DB.prepare("UPDATE trading_authorizations SET status='paused',permission_version=permission_version+1,updated_at=? WHERE authorization_id=? AND owner_id=? AND status IN ('pending_confirmation','active')")
      .bind(now, id, ownerId).run();
    if (!changed.meta.changes) return json({ error: "Authorization is already paused or revoked." }, 409);
    await audit(env.MEDIA_DB, id, ownerId, "owner_paused_trading_authorization", {}, now);
    return json({ paused: true, authorizationId: id, liveExecutionEnabled: false });
  }
  const changed = await env.MEDIA_DB.prepare("UPDATE trading_authorizations SET status='revoked',encrypted_trade_credentials='',permission_version=permission_version+1,updated_at=? WHERE authorization_id=? AND owner_id=? AND status!='revoked'")
    .bind(now, id, ownerId).run();
  if (!changed.meta.changes) return json({ error: "Authorization is already revoked." }, 409);
  await audit(env.MEDIA_DB, id, ownerId, "owner_revoked_trading_authorization", { credentialsErased: true }, now);
  return json({ revoked: true, authorizationId: id, credentialsErased: true, liveExecutionEnabled: false });
}
