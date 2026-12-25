import type { Env } from "./types";
import { requireSessionOwner } from "./auth";

type Obj = Record<string, unknown>;
type Credentials = { apiKey: string; apiSecret: string };
const ORIGIN = "https://api.pro.coins.ph";
const MAX_BODY = 4096;
const CONFIRM_TEXT = "PLACE_THIS_COINS_PH_ORDER";

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }
});

function encode(bytes: Uint8Array): string {
  let raw = ""; for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decode(value: string): Uint8Array {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function sha256(value: string): Promise<string> {
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
  return Array.from(signature, b => b.toString(16).padStart(2, "0")).join("");
}
async function encryptionKey(env: Env): Promise<CryptoKey> {
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Encrypted credential storage is not configured.");
  const raw = decode(env.OAUTH_TOKEN_ENCRYPTION_KEY);
  if (raw.length !== 32) throw new Error("Credential encryption key must be 32 bytes.");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encrypt(env: Env, credentials: Credentials): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(env), new TextEncoder().encode(JSON.stringify(credentials)));
  return encode(iv) + "." + encode(new Uint8Array(ciphertext));
}
async function decrypt(env: Env, value: string): Promise<Credentials> {
  const [iv, data] = value.split(".");
  if (!iv || !data) throw new Error("Stored credentials are invalid.");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, await encryptionKey(env), decode(data));
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as Obj;
  if (typeof parsed.apiKey !== "string" || typeof parsed.apiSecret !== "string") throw new Error("Stored credentials are invalid.");
  return { apiKey: parsed.apiKey, apiSecret: parsed.apiSecret };
}
async function readJson(response: Response): Promise<unknown> {
  const raw = await response.text();
  if (raw.length > 64 * 1024) throw new Error("Coins.ph response exceeded the size limit.");
  try { return raw ? JSON.parse(raw) as unknown : {}; } catch { throw new Error("Coins.ph returned invalid JSON."); }
}
async function signedRequest(credentials: Credentials, method: "GET" | "POST", path: string, values: Record<string, string> = {}): Promise<{ status: number; data: unknown }> {
  const params = new URLSearchParams(values);
  params.set("recvWindow", "5000");
  params.set("timestamp", String(Date.now()));
  params.set("signature", await hmac(credentials.apiSecret, params.toString()));
  const response = await fetch(ORIGIN + path + "?" + params.toString(), {
    method, headers: { "X-COINS-APIKEY": credentials.apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(10000), redirect: "error"
  });
  return { status: response.status, data: await readJson(response) };
}
async function verifySpotKey(credentials: Credentials): Promise<void> {
  const response = await signedRequest(credentials, "GET", "/openapi/v1/api-keys");
  if (response.status < 200 || response.status >= 300 || !Array.isArray(response.data)) throw new Error("Coins.ph could not verify the API key permissions.");
  const keyRow = response.data.find(item => item && typeof item === "object" && (item as Obj).apiKey === credentials.apiKey) as Obj | undefined;
  const types = keyRow?.apiType;
  const allowed = Array.isArray(types) && types.length === 2 && types.includes("Enable Spot") &&
    types.includes("Enable Account") && keyRow?.status === "ENABLE";
  if (!allowed) throw new Error("Use an enabled Coins.ph API key with exactly Spot and Account permissions. Convert, Crypto Wallet, Fiat, transfer, and withdrawal permissions are not accepted.");
}
export function assertCoinsSpotTradingKey(row: Obj | undefined, apiKey: string): void {
  const types = row?.apiType;
  if (!row || row.apiKey !== apiKey || row.status !== "ENABLE" || !Array.isArray(types) ||
      types.length !== 2 || !types.includes("Enable Spot") || !types.includes("Enable Account")) {
    throw new Error("Coins.ph key must be enabled with exactly Spot and Account permissions. Wallet, Fiat, Convert, transfer, and withdrawal scopes are rejected.");
  }
}
export type CoinsphLimitOrder = { symbol: string; side: "BUY" | "SELL"; quantity: string; price: string };
export function validateCoinsphLimitOrder(value: Obj): { ok: true; order: CoinsphLimitOrder } | { ok: false; error: string } {
  const symbol = typeof value.symbol === "string" ? value.symbol.trim().toUpperCase() : "";
  const side = value.side;
  const quantity = typeof value.quantity === "number" ? String(value.quantity) : typeof value.quantity === "string" ? value.quantity.trim() : "";
  const price = typeof value.price === "number" ? String(value.price) : typeof value.price === "string" ? value.price.trim() : "";
  const decimal = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,18})?$/;
  if (!/^[A-Z0-9]{5,24}$/.test(symbol) || (side !== "BUY" && side !== "SELL") ||
      !decimal.test(quantity) || Number(quantity) <= 0 || !decimal.test(price) || Number(price) <= 0 ||
      !Number.isFinite(Number(quantity) * Number(price)) || Number(quantity) * Number(price) > 1_000_000) {
    return { ok: false, error: "Only a bounded Spot LIMIT order is supported. Provide a valid pair, BUY/SELL side, positive quantity and price, with notional value no greater than 1,000,000 quote units." };
  }
  return { ok: true, order: { symbol, side, quantity, price } };
}
async function owner(request: Request, env: Env): Promise<string | Response> {
  const url = new URL(request.url);
  if (url.protocol !== "https:" || request.headers.get("origin") !== url.origin) return json({ error: "Same-origin HTTPS request required." }, 403);
  const result = await requireSessionOwner(request, env);
  return result instanceof Response ? json({ error: "Sign in to EPLER AI first." }, result.status) : result.ownerId;
}
async function readBody(request: Request): Promise<Obj | Response> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (declared > MAX_BODY || !request.body) return json({ error: "A small JSON request body is required." }, declared > MAX_BODY ? 413 : 400);
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  try {
    while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > MAX_BODY) { await reader.cancel(); return json({ error: "Request too large." }, 413); } chunks.push(value); }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size); let offset = 0; for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); return value && typeof value === "object" && !Array.isArray(value) ? value as Obj : json({ error: "JSON object required." }, 400); }
  catch { return json({ error: "Valid JSON required." }, 400); }
}
async function audit(db: D1Database, intentId: string, ownerId: string, event: string, detail: unknown, at: string) {
  await db.prepare("INSERT INTO coinsph_order_audit (audit_id,intent_id,owner_id,event,detail_json,occurred_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), intentId, ownerId, event, JSON.stringify(detail).slice(0, 2000), at).run();
}

export async function handleCoinsphTradingRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/coinsph/")) return json({ error: "Not found." }, 404);
  if (!env.MEDIA_DB || !env.OAUTH_TOKEN_ENCRYPTION_KEY) return json({ error: "Secure D1 credential storage is not configured. No trading action was performed." }, 503);
  const ownerId = await owner(request, env); if (ownerId instanceof Response) return ownerId;

  if (url.pathname === "/api/coinsph/trading/connect" && request.method === "POST") {
    if (env.COINSPH_EGRESS_IP_VERIFIED !== "true") return json({ error: "Coins.ph requires an IP-whitelisted API key. EPLER AI does not yet have a verified stable outbound IP, so do not submit your API key yet." }, 503);
    const body = await readBody(request); if (body instanceof Response) return body;
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const apiSecret = typeof body.apiSecret === "string" ? body.apiSecret.trim() : "";
    const label = typeof body.label === "string" ? body.label.trim() : "";
    if (apiKey.length < 8 || apiKey.length > 256 || apiSecret.length < 16 || apiSecret.length > 512 || label.length > 80) return json({ error: "Valid API key, secret, and optional short label required." }, 400);
    try {
      const credentials = { apiKey, apiSecret }; await verifySpotKey(credentials);
      const accountId = "spot-key-" + (await sha256(apiKey)).slice(0, 20);
      const connectionId = crypto.randomUUID(), now = new Date().toISOString(), encrypted = await encrypt(env, credentials);
      await env.MEDIA_DB.prepare("INSERT INTO connected_accounts (connection_id,owner_id,provider,account_id,account_label,token_vault_reference,scopes_json,status,connected_at,updated_at,token_ciphertext,token_expires_at) VALUES (?,?, 'coinsph',?,?,?,?,'connected',?,?,?,NULL) ON CONFLICT(owner_id,provider,account_id) DO UPDATE SET account_label=excluded.account_label,token_vault_reference='encrypted-d1:'||connected_accounts.connection_id,scopes_json=excluded.scopes_json,status='connected',updated_at=excluded.updated_at,token_ciphertext=excluded.token_ciphertext,token_expires_at=NULL")
        .bind(connectionId, ownerId, accountId, label || "Coins.ph Spot trading", "encrypted-d1:" + connectionId, JSON.stringify(["trade_prepare"]), now, now, encrypted).run();
      const row = await env.MEDIA_DB.prepare("SELECT connection_id,account_id,account_label,status FROM connected_accounts WHERE owner_id=? AND provider='coinsph' AND account_id=?").bind(ownerId, accountId).first<Obj>();
      if (!row) return json({ error: "Verified Coins.ph connection could not be saved." }, 500);
      return json({ connected: true, account: row, tradingAdapter: "spot_limit_orders", liveExecutionEnabled: env.COINSPH_LIVE_TRADING_ENABLED === "true", note: "Spot-only key verified and encrypted. Each order still requires its own exact review and confirmation. Withdrawals and transfers are not supported." }, 201);
    } catch (error) { return json({ error: error instanceof Error ? error.message : "Coins.ph key verification failed." }, 422); }
  }

  if (url.pathname === "/api/coinsph/orders/prepare" && request.method === "POST") {
    if (env.COINSPH_EGRESS_IP_VERIFIED !== "true") return json({ error: "Coins.ph order access is blocked until a stable outbound IP is verified and whitelisted." }, 503);
    const body = await readBody(request); if (body instanceof Response) return body;
    const connectionId = typeof body.connectionId === "string" ? body.connectionId : "";
    const validated = validateCoinsphLimitOrder(body);
    if (!connectionId || !/^[0-9a-f-]{36}$/i.test(connectionId) || !validated.ok) return json({ error: !validated.ok ? validated.error : "A valid Coins.ph connection is required." }, 400);
    const account = await env.MEDIA_DB.prepare("SELECT account_id,token_ciphertext,status FROM connected_accounts WHERE connection_id=? AND owner_id=? AND provider='coinsph' LIMIT 1")
      .bind(connectionId, ownerId).first<{ account_id: string; token_ciphertext: string | null; status: string }>();
    if (!account || account.status !== "connected" || !account.token_ciphertext) return json({ error: "Connected Coins.ph Spot account not found." }, 404);
    const clientOrderId = "epler" + crypto.randomUUID().replace(/-/g, "").slice(0, 28);
    try {
      const credentials = await decrypt(env, account.token_ciphertext); await verifySpotKey(credentials);
      const pairResponse = await fetch(ORIGIN + "/openapi/v1/pairs", { headers: { accept: "application/json" }, signal: AbortSignal.timeout(10000), redirect: "error" });
      const pairs = await readJson(pairResponse);
      if (!pairResponse.ok || !Array.isArray(pairs) || !pairs.some(item => item && typeof item === "object" && (item as Obj).symbol === validated.order.symbol)) return json({ error: "Coins.ph does not currently list this trading pair." }, 422);
      const values = { symbol: validated.order.symbol, side: validated.order.side, type: "LIMIT", timeInForce: "GTC", quantity: validated.order.quantity, price: validated.order.price, newClientOrderId: clientOrderId, newOrderRespType: "RESULT", stpFlag: "CB" };
      const preflight = await signedRequest(credentials, "POST", "/openapi/v1/order/test", values);
      if (preflight.status < 200 || preflight.status >= 300) return json({ error: "Coins.ph rejected the test-order preflight. No live order was sent.", providerStatus: preflight.status }, 422);
      const intentId = crypto.randomUUID(), now = new Date(), expiresAt = new Date(now.getTime() + 5 * 60_000).toISOString();
      await env.MEDIA_DB.prepare("INSERT INTO coinsph_order_intents (intent_id,owner_id,connection_id,account_id,symbol,side,quantity,price,client_order_id,status,expires_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,'pending_approval',?,?,?)")
        .bind(intentId, ownerId, connectionId, account.account_id, validated.order.symbol, validated.order.side, validated.order.quantity, validated.order.price, clientOrderId, expiresAt, now.toISOString(), now.toISOString()).run();
      await audit(env.MEDIA_DB, intentId, ownerId, "order_preflight_passed_pending_owner_approval", { ...validated.order, orderType: "LIMIT", timeInForce: "GTC", liveOrderSent: false }, now.toISOString());
      return json({ intent: { intentId, connectionId, symbol: validated.order.symbol, side: validated.order.side, quantity: validated.order.quantity, price: validated.order.price, orderType: "LIMIT", timeInForce: "GTC", estimatedQuoteNotional: String(Number(validated.order.quantity) * Number(validated.order.price)), expiresAt, status: "pending_approval" }, requiresExactOrderConfirmation: true, liveOrderSent: false, liveExecutionEnabled: env.COINSPH_LIVE_TRADING_ENABLED === "true", note: "Preflight validated this limit order only. Review every field; no money has been spent." }, 201);
    } catch { return json({ error: "Coins.ph order preflight failed. No live order was sent." }, 502); }
  }

  const confirm = url.pathname.match(/^\/api\/coinsph\/orders\/([0-9a-f-]{36})\/confirm$/i);
  if (confirm && request.method === "POST") {
    const body = await readBody(request); if (body instanceof Response) return body;
    if (body.confirm !== CONFIRM_TEXT) return json({ error: "Exact order confirmation phrase is required." }, 400);
    if (env.COINSPH_EGRESS_IP_VERIFIED !== "true" || env.COINSPH_LIVE_TRADING_ENABLED !== "true") return json({ error: "Live Coins.ph order submission is deliberately disabled until stable egress, security review, risk/balance checks, and explicit enablement are complete." }, 503);
    const id = confirm[1], now = new Date().toISOString();
    const intent = await env.MEDIA_DB.prepare("SELECT connection_id,account_id,symbol,side,quantity,price,client_order_id,status,expires_at FROM coinsph_order_intents WHERE intent_id=? AND owner_id=? LIMIT 1").bind(id, ownerId).first<{connection_id:string;account_id:string;symbol:string;side:"BUY"|"SELL";quantity:string;price:string;client_order_id:string;status:string;expires_at:string}>();
    if (!intent || intent.status !== "pending_approval") return json({ error: "Order intent is missing, expired, or already handled. Never retry an uncertain order automatically." }, 409);
    if (Date.parse(intent.expires_at) <= Date.now()) {
      await env.MEDIA_DB.prepare("UPDATE coinsph_order_intents SET status='expired',updated_at=? WHERE intent_id=? AND owner_id=? AND status='pending_approval'").bind(now,id,ownerId).run();
      return json({ error: "Order review expired. Prepare a fresh order." }, 409);
    }
    const account = await env.MEDIA_DB.prepare("SELECT token_ciphertext,status,account_id FROM connected_accounts WHERE connection_id=? AND owner_id=? AND provider='coinsph' LIMIT 1").bind(intent.connection_id,ownerId).first<{token_ciphertext:string|null;status:string;account_id:string}>();
    if (!account || account.status !== "connected" || !account.token_ciphertext || account.account_id !== intent.account_id) return json({ error: "Coins.ph account disconnected or changed. No order submitted." }, 409);
    const claimed = await env.MEDIA_DB.prepare("UPDATE coinsph_order_intents SET status='submitting',updated_at=? WHERE intent_id=? AND owner_id=? AND status='pending_approval' AND expires_at>?").bind(now,id,ownerId,now).run();
    if (!claimed.meta.changes) return json({ error: "Order was already confirmed, changed, or expired." }, 409);
    await audit(env.MEDIA_DB,id,ownerId,"owner_confirmed_exact_order",{symbol:intent.symbol,side:intent.side,quantity:intent.quantity,price:intent.price},now);
    try {
      const credentials = await decrypt(env,account.token_ciphertext); await verifySpotKey(credentials);
      const result = await signedRequest(credentials,"POST","/openapi/v1/order",{symbol:intent.symbol,side:intent.side,type:"LIMIT",timeInForce:"GTC",quantity:intent.quantity,price:intent.price,newClientOrderId:intent.client_order_id,newOrderRespType:"RESULT",stpFlag:"CB"});
      if (result.status >= 200 && result.status < 300 && result.data && typeof result.data === "object" && !Array.isArray(result.data)) {
        const data = result.data as Obj;
        await env.MEDIA_DB.prepare("UPDATE coinsph_order_intents SET status='accepted',provider_order_id=?,provider_result_json=?,updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'")
          .bind(data.orderId === undefined ? null : String(data.orderId), JSON.stringify(data).slice(0,8000), new Date().toISOString(),id,ownerId).run();
        await audit(env.MEDIA_DB,id,ownerId,"provider_accepted_order",{providerOrderId:data.orderId ?? null,status:data.status ?? "accepted"},new Date().toISOString());
        return json({ accepted: true, intentId:id, providerOrderId:data.orderId ?? null, providerStatus:data.status ?? "accepted", note:"Coins.ph accepted the exact confirmed limit order. This does not guarantee a fill or profit." });
      }
      const status = result.status >= 500 ? "outcome_unknown" : "rejected";
      await env.MEDIA_DB.prepare("UPDATE coinsph_order_intents SET status=?,provider_result_json=?,updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'")
        .bind(status,JSON.stringify(result.data).slice(0,8000),new Date().toISOString(),id,ownerId).run();
      await audit(env.MEDIA_DB,id,ownerId,status,{httpStatus:result.status},new Date().toISOString());
      return json({ accepted:false, status, intentId:id, note:status==="outcome_unknown"?"Provider response was uncertain. Check Coins.ph order history; do not resubmit automatically.":"Coins.ph rejected the order. Review the provider response and prepare a new order if appropriate." }, status==="outcome_unknown"?502:422);
    } catch {
      await env.MEDIA_DB.prepare("UPDATE coinsph_order_intents SET status='outcome_unknown',updated_at=? WHERE intent_id=? AND owner_id=? AND status='submitting'").bind(new Date().toISOString(),id,ownerId).run();
      await audit(env.MEDIA_DB,id,ownerId,"outcome_unknown_after_submit_attempt",{},new Date().toISOString());
      return json({ accepted:false, status:"outcome_unknown", intentId:id, note:"The request outcome is uncertain. Check Coins.ph order history before doing anything else. EPLER AI will not retry it automatically." },502);
    }
  }

  if (url.pathname.startsWith("/api/coinsph/orders/") && request.method === "GET") {
    const id = url.pathname.split("/")[4] || "";
    const row = await env.MEDIA_DB.prepare("SELECT intent_id,symbol,side,quantity,price,status,provider_order_id,expires_at,created_at,updated_at FROM coinsph_order_intents WHERE intent_id=? AND owner_id=? LIMIT 1").bind(id,ownerId).first<Obj>();
    return row ? json({ order: row }) : json({ error: "Order intent not found." },404);
  }
  return json({ error: "Coins.ph trading route not found." },404);
}
