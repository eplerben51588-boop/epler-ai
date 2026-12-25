import type { Env } from "./types";
import { requireSessionOwner } from "./auth";
import { checkActiveAppPermission, recheckAppPermission } from "./app-permissions";

type Provider = "binance" | "bybit" | "coinsph";
type Credentials = { apiKey: string; apiSecret: string };
type JsonObject = Record<string, unknown>;

const PROVIDERS = new Set<Provider>(["binance", "bybit", "coinsph"]);
const MAX_REQUEST_BYTES = 8 * 1024;
const BALANCE_PERMISSION_MINUTES = 5;

function reply(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer"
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
export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
  return Array.from(sig, b => b.toString(16).padStart(2, "0")).join("");
}
async function sha256Hex(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
async function encryptionKey(env: Env): Promise<CryptoKey> {
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Secure credential encryption is not configured.");
  const raw = decode(env.OAUTH_TOKEN_ENCRYPTION_KEY);
  if (raw.length !== 32) throw new Error("Credential encryption key must be 32 bytes.");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptCredentials(env: Env, credentials: Credentials): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(env),
    new TextEncoder().encode(JSON.stringify(credentials)));
  return encode(iv) + "." + encode(new Uint8Array(ciphertext));
}
async function decryptCredentials(env: Env, ciphertext: string): Promise<Credentials> {
  const [iv, encrypted] = ciphertext.split(".");
  if (!iv || !encrypted) throw new Error("Stored credential record is invalid.");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, await encryptionKey(env), decode(encrypted));
  const value = JSON.parse(new TextDecoder().decode(plain)) as JsonObject;
  if (typeof value.apiKey !== "string" || typeof value.apiSecret !== "string") throw new Error("Stored credentials are invalid.");
  return { apiKey: value.apiKey, apiSecret: value.apiSecret };
}
async function boundedJsonValue(response: Response, maxBytes = 128 * 1024): Promise<unknown> {
  const declared = Number(response.headers.get("content-length") || "0");
  if (declared > maxBytes || !response.body) throw new Error("Provider response is too large or empty.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) { await reader.cancel(); throw new Error("Provider response is too large."); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
  if (!value || typeof value !== "object") throw new Error("Provider returned an invalid response.");
  return value;
}
async function boundedJson(response: Response, maxBytes = 128 * 1024): Promise<JsonObject> {
  const value = await boundedJsonValue(response, maxBytes);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Provider returned an invalid response.");
  return value as JsonObject;
}
async function boundedJsonArray(response: Response, maxBytes = 64 * 1024): Promise<unknown[]> {
  const value = await boundedJsonValue(response, maxBytes);
  if (!Array.isArray(value)) throw new Error("Provider returned an invalid list response.");
  return value;
}
async function providerGet(url: string, headers: Record<string, string>): Promise<JsonObject> {
  const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(10000), redirect: "error" });
  const data = await boundedJson(response);
  if (!response.ok) throw new Error("Provider authorization or read request failed.");
  return data;
}
export function assertBinanceReadOnly(data: JsonObject): void {
  if (data.enableReading !== true) throw new Error("The Binance API key does not have account-read access.");
  const writeFlags = [
    "enableWithdrawals", "enableInternalTransfer", "permitsUniversalTransfer",
    "enableMargin", "enableFutures", "enableVanillaOptions",
    "enableSpotAndMarginTrading", "enablePortfolioMarginTrading", "enableFixApiTrade"
  ];
  if (writeFlags.some(flag => data[flag] === true)) {
    throw new Error("This Binance API key has money-movement or trading permissions. Create a read-only key with all trading, transfer, and withdrawal permissions disabled.");
  }
}
export function assertBybitReadOnly(data: JsonObject): string {
  const result = data.result as JsonObject | undefined;
  if (data.retCode !== 0 || !result || result.readOnly !== 1 || typeof result.userID !== "number" && typeof result.userID !== "string") {
    throw new Error("Bybit key must be verified as read-only. Set Read-Only to enabled in the API key settings.");
  }
  // Bybit's documented readOnly=1 flag is the authoritative write-disable control;
  // permission arrays may still list read/query categories such as order history.
  return String(result.userID);
}
async function binanceRequest(credentials: Credentials, path: string): Promise<JsonObject> {
  const params = new URLSearchParams({ recvWindow: "5000", timestamp: String(Date.now()) });
  const signature = await hmacHex(credentials.apiSecret, params.toString());
  params.set("signature", signature);
  return providerGet("https://api.binance.com" + path + "?" + params.toString(), {
    "X-MBX-APIKEY": credentials.apiKey, accept: "application/json"
  });
}
async function bybitRequest(credentials: Credentials, path: string, query = ""): Promise<JsonObject> {
  const timestamp = String(Date.now()), recvWindow = "5000";
  const signature = await hmacHex(credentials.apiSecret, timestamp + credentials.apiKey + recvWindow + query);
  return providerGet("https://api.bybit.com" + path + (query ? "?" + query : ""), {
    "X-BAPI-API-KEY": credentials.apiKey,
    "X-BAPI-TIMESTAMP": timestamp,
    "X-BAPI-RECV-WINDOW": recvWindow,
    "X-BAPI-SIGN": signature,
    accept: "application/json"
  });
}
async function coinsSignedUrl(credentials: Credentials, path: string): Promise<string> {
  const params = new URLSearchParams({ recvWindow: "5000", timestamp: String(Date.now()) });
  const signature = await hmacHex(credentials.apiSecret, params.toString());
  params.set("signature", signature);
  return "https://api.pro.coins.ph" + path + "?" + params.toString();
}
async function coinsRequestObject(credentials: Credentials, path: string): Promise<JsonObject> {
  const response = await fetch(await coinsSignedUrl(credentials, path), {
    method: "GET", headers: { "X-COINS-APIKEY": credentials.apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(10000), redirect: "error"
  });
  const data = await boundedJson(response);
  if (!response.ok) throw new Error("Coins.ph account read failed.");
  return data;
}
async function coinsRequestArray(credentials: Credentials, path: string): Promise<unknown[]> {
  const response = await fetch(await coinsSignedUrl(credentials, path), {
    method: "GET", headers: { "X-COINS-APIKEY": credentials.apiKey, accept: "application/json" },
    signal: AbortSignal.timeout(10000), redirect: "error"
  });
  const data = await boundedJsonArray(response);
  if (!response.ok) throw new Error("Coins.ph API key verification failed.");
  return data;
}
export function assertCoinsReadOnly(rows: unknown[], apiKey: string): void {
  const record = rows.find(item => item && typeof item === "object" && (item as JsonObject).apiKey === apiKey) as JsonObject | undefined;
  if (!record || record.status !== "ENABLE" || !Array.isArray(record.apiType) ||
      record.apiType.length !== 1 || record.apiType[0] !== "Read only") {
    throw new Error("Coins.ph API key must be enabled and have the Read only role only. Remove Spot, Convert, Crypto Wallet, Fiat, and Account permissions.");
  }
}
async function verifyReadOnly(provider: Provider, credentials: Credentials): Promise<{ accountId: string; label: string }> {
  const fingerprint = (await sha256Hex(credentials.apiKey)).slice(0, 16);
  if (provider === "coinsph") {
    const keyRows = await coinsRequestArray(credentials, "/openapi/v1/api-keys");
    assertCoinsReadOnly(keyRows, credentials.apiKey);
    const profile = await coinsRequestObject(credentials, "/openapi/v1/account");
    const email = typeof profile.email === "string" ? profile.email.trim().toLowerCase() : "";
    if (!email || email.length > 254) throw new Error("Coins.ph did not return a verified account identifier.");
    return { accountId: email, label: "Coins.ph · " + email };
  }
  if (provider === "binance") {
    const restrictions = await binanceRequest(credentials, "/sapi/v1/account/apiRestrictions");
    assertBinanceReadOnly(restrictions);
    const account = await binanceRequest(credentials, "/api/v3/account");
    if (!Array.isArray(account.balances)) throw new Error("Binance account verification returned an unexpected response.");
    return { accountId: "key-" + fingerprint, label: "Binance · " + credentials.apiKey.slice(-4) };
  }
  const keyInfo = await bybitRequest(credentials, "/v5/user/query-api");
  const userId = assertBybitReadOnly(keyInfo);
  const balance = await bybitRequest(credentials, "/v5/account/wallet-balance", "accountType=UNIFIED");
  if (balance.retCode !== 0 || !balance.result) throw new Error("Bybit account verification failed.");
  return { accountId: userId, label: "Bybit · UID " + userId };
}
async function readBalances(provider: Provider, credentials: Credentials, beforeEachRequest: () => Promise<boolean>): Promise<unknown[]> {
  if (provider === "coinsph") {
    if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
    const keyRows = await coinsRequestArray(credentials, "/openapi/v1/api-keys");
    const keyRow = keyRows.find(item => item && typeof item === "object" && (item as JsonObject).apiKey === credentials.apiKey) as JsonObject | undefined;
    const apiTypes = keyRow?.apiType;
    const readOnlyKey = keyRow?.status === "ENABLE" && Array.isArray(apiTypes) && apiTypes.length === 1 && apiTypes[0] === "Read only";
    const spotAccountReadKey = keyRow?.status === "ENABLE" && Array.isArray(apiTypes) &&
      apiTypes.includes("Enable Spot") && apiTypes.every(type => type === "Enable Spot" || type === "Enable Account");
    if (!readOnlyKey && !spotAccountReadKey) throw new Error("Coins.ph balance reads require an enabled Read only key or an enabled Spot-only key with optional Account permission. Wallet, Fiat, Convert, transfer, and withdrawal permissions are rejected.");
    if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
    const data = await coinsRequestObject(credentials, "/openapi/account/v3/crypto-accounts");
    const rows = data["crypto-accounts"];
    if (!Array.isArray(rows)) throw new Error("Coins.ph returned an unexpected balance response.");
    return rows.slice(0, 250).map(item => {
      const row = item && typeof item === "object" ? item as JsonObject : {};
      return { id: row.id, currency: row.currency, balance: row.balance, pending_balance: row.pending_balance };
    });
  }
  if (provider === "binance") {
    if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
    const restrictions = await binanceRequest(credentials, "/sapi/v1/account/apiRestrictions");
    assertBinanceReadOnly(restrictions);
    if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
    const account = await binanceRequest(credentials, "/api/v3/account");
    if (!Array.isArray(account.balances)) throw new Error("Binance returned an unexpected balance response.");
    return (account.balances as unknown[]).filter((item) => {
      if (!item || typeof item !== "object") return false;
      const row = item as JsonObject;
      return Number(row.free || 0) !== 0 || Number(row.locked || 0) !== 0;
    }).slice(0, 250).map(item => {
      const row = item as JsonObject;
      return { asset: row.asset, free: row.free, locked: row.locked };
    });
  }
  if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
  const keyInfo = await bybitRequest(credentials, "/v5/user/query-api");
  assertBybitReadOnly(keyInfo);
  if (!await beforeEachRequest()) throw new Error("Balance permission expired or was revoked.");
  const response = await bybitRequest(credentials, "/v5/account/wallet-balance", "accountType=UNIFIED");
  if (response.retCode !== 0 || !response.result || typeof response.result !== "object") throw new Error("Bybit returned an unexpected balance response.");
  const result = response.result as JsonObject;
  if (!Array.isArray(result.list)) return [];
  return result.list.slice(0, 10).map(item => {
    const row = item && typeof item === "object" ? item as JsonObject : {};
    const coins = Array.isArray(row.coin) ? row.coin.slice(0, 100).map(entry => {
      const coin = entry && typeof entry === "object" ? entry as JsonObject : {};
      return { coin: coin.coin, equity: coin.equity, usdValue: coin.usdValue, walletBalance: coin.walletBalance, locked: coin.locked };
    }) : [];
    return { accountType: row.accountType, totalEquity: row.totalEquity, totalWalletBalance: row.totalWalletBalance, totalAvailableBalance: row.totalAvailableBalance, coin: coins };
  });
}
function validProvider(value: string): value is Provider {
  return PROVIDERS.has(value as Provider);
}
async function readRequestBody(request: Request): Promise<JsonObject | Response> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES) return reply({ error: "Request is too large." }, 413);
  if (!request.body) return reply({ error: "A JSON request body is required." }, 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return reply({ error: "Request is too large." }, 413);
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return reply({ error: "A JSON object is required." }, 400);
    return parsed as JsonObject;
  } catch { return reply({ error: "A valid JSON request is required." }, 400); }
}
async function ownerFor(request: Request, env: Env): Promise<string | Response> {
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin || url.protocol !== "https:") return reply({ error: "Same-origin HTTPS request required." }, 403);
  const owner = await requireSessionOwner(request, env);
  return owner instanceof Response ? reply({ error: "Sign in to EPLER AI first." }, owner.status) : owner.ownerId;
}

export async function handleFinancialConnectionRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/financial-connections/")) return reply({ error: "Not found." }, 404);
  if (!["POST"].includes(request.method)) return reply({ error: "Method not allowed." }, 405);
  if (!env.MEDIA_DB) return reply({ error: "Secure account storage is not configured. No financial account was connected." }, 503);
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) return reply({ error: "Encrypted credential storage is not configured. No financial account was connected." }, 503);
  const owner = await ownerFor(request, env);
  if (owner instanceof Response) return owner;

  const connect = url.pathname.match(/^\/api\/financial-connections\/(binance|bybit|coinsph)$/);
  if (connect) {
    const provider = connect[1] as Provider;
    const body = await readRequestBody(request);
    if (body instanceof Response) return body;
    const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
    const apiSecret = typeof body.apiSecret === "string" ? body.apiSecret.trim() : "";
    const label = typeof body.label === "string" ? body.label.trim() : "";
    if (apiKey.length < 8 || apiKey.length > 256 || apiSecret.length < 16 || apiSecret.length > 512 ||
        label.length > 80 || /[\\r\\n]/.test(apiKey + apiSecret)) {
      return reply({ error: "Enter a valid API key and secret, and an optional account label (maximum 80 characters)." }, 400);
    }
    try {
      const credentials = { apiKey, apiSecret };
      const verified = await verifyReadOnly(provider, credentials);
      const ciphertext = await encryptCredentials(env, credentials);
      const now = new Date().toISOString();
      const connectionId = crypto.randomUUID();
      const accountLabel = label || verified.label;
      const result = await env.MEDIA_DB.prepare(
        "INSERT INTO connected_accounts (connection_id,owner_id,provider,account_id,account_label,token_vault_reference,scopes_json,status,connected_at,updated_at,token_ciphertext,token_expires_at) VALUES (?,?,?,?,?,?,?,'connected',?,?,?,NULL) ON CONFLICT(owner_id,provider,account_id) DO UPDATE SET account_label=excluded.account_label,token_vault_reference='encrypted-d1:'||connected_accounts.connection_id,scopes_json=excluded.scopes_json,status='connected',updated_at=excluded.updated_at,token_ciphertext=excluded.token_ciphertext,token_expires_at=NULL"
      ).bind(connectionId, owner, provider, verified.accountId, accountLabel, "encrypted-d1:" + connectionId, JSON.stringify(["balances"]), now, now, ciphertext).run();
      const row = await env.MEDIA_DB.prepare(
        "SELECT connection_id,account_id,account_label,status FROM connected_accounts WHERE owner_id=? AND provider=? AND account_id=?"
      ).bind(owner, provider, verified.accountId).first<JsonObject>();
      if (!row || !result.meta.changes) return reply({ error: "The verified account could not be saved." }, 500);
      return reply({ connected: true, provider, account: row, grantedPermissions: [], note: "Credentials were verified as read-only and encrypted. Balance access still requires a separate in-app approval." }, 201);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const safe = /read-only|permissions|trading|withdrawal|transfer|access|verification|invalid|failed/i.test(message)
        ? message : "The provider could not verify this account. Check the API key, secret, IP restrictions, and read-only permissions.";
      return reply({ error: safe }, 422);
    }
  }

  const balancesMatch = url.pathname.match(/^\/api\/financial-connections\/([0-9a-f-]{36})\/balances$/i);
  if (balancesMatch) {
    const connectionId = balancesMatch[1];
    const account = await env.MEDIA_DB.prepare(
      "SELECT provider,account_id,account_label,token_ciphertext,status FROM connected_accounts WHERE connection_id=? AND owner_id=? AND status='connected' LIMIT 1"
    ).bind(connectionId, owner).first<{ provider: string; account_id: string; account_label: string; token_ciphertext: string | null; status: string }>();
    if (!account || !account.token_ciphertext || !validProvider(account.provider)) return reply({ error: "Connected financial account not found. Reconnect it if necessary." }, 404);

    const permissionId = crypto.randomUUID();
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + BALANCE_PERMISSION_MINUTES * 60_000).toISOString();
    const purpose = "One-time balance refresh requested from this exact connected account.";
    await env.MEDIA_DB.batch([
      env.MEDIA_DB.prepare(
        "INSERT INTO app_permissions (permission_id,owner_id,provider,account_id,data_categories_json,purpose,requested_duration_minutes,status,permission_version,created_at,approved_at,expires_at,updated_at) VALUES (?,?,?,?,?,?,?,'approved',1,?,?,?,?)"
      ).bind(permissionId, owner, account.provider, account.account_id, JSON.stringify(["balances"]), purpose,
        BALANCE_PERMISSION_MINUTES, createdAt, createdAt, expiresAt, createdAt),
      env.MEDIA_DB.prepare(
        "INSERT INTO app_permission_audit (audit_id,permission_id,owner_id,event,occurred_at) VALUES (?,?,?,'requested',?),(?,?,?,'approved',?)"
      ).bind(crypto.randomUUID(), permissionId, owner, createdAt, crypto.randomUUID(), permissionId, owner, createdAt)
    ]);

    const scope = { permissionId, ownerId: owner, provider: account.provider, accountId: account.account_id, dataCategory: "balances" };
    const grant = await checkActiveAppPermission(env.MEDIA_DB, scope);
    if (!grant.allowed || grant.permissionVersion !== 1) return reply({ error: "Balance permission could not be verified." }, 403);

    try {
      const credentials = await decryptCredentials(env, account.token_ciphertext);
      if (!await recheckAppPermission(env.MEDIA_DB, scope, grant.permissionVersion)) {
        return reply({ error: "Balance permission expired or was revoked." }, 403);
      }
      const balances = await readBalances(account.provider, credentials, () => recheckAppPermission(env.MEDIA_DB, scope, grant.permissionVersion!));
      if (!await recheckAppPermission(env.MEDIA_DB, scope, grant.permissionVersion)) {
        return reply({ error: "Balance permission expired or was revoked during the request." }, 403);
      }
      return reply({ provider: account.provider, account: account.account_label, balances,
        permission: { permissionId, category: "balances", expiresAt, oneTimeRefresh: true },
        note: "Read-only balance data. No orders, transfers, withdrawals, or payments were performed." });
    } catch {
      return reply({ error: "Balance retrieval failed. Check the provider account and read-only API key, then reconnect if needed." }, 502);
    }
  }
  return reply({ error: "Financial connection route not found." }, 404);
}
