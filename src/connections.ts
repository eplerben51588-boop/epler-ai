import { requireSessionOwner } from "./auth";
import type { Env } from "./types";
import { isConnectedProvider } from "./connected-providers";

type ProviderConfig = {
  clientId: string; clientSecret: string; authorizeUrl: string; tokenUrl: string;
  userInfoUrl: string; scopes: string[]; maxAccounts?: number; revocationUrl?: string;
};
type ProviderMap = Record<string, ProviderConfig>;

const FINANCIAL_PROVIDER_IDS = new Set([
  "coinsph", "maya", "gcash", "binance", "bybit", "okx", "kraken",
  "coinbase", "interactive-brokers", "etoro"
]);

/** Financial providers stay fail-closed until their dedicated API/auth adapters are implemented. */
export function supportsGenericOAuthFlow(provider: string): boolean {
  return isConnectedProvider(provider) && !FINANCIAL_PROVIDER_IDS.has(provider);
}

export type FinancialProviderReadiness = {
  provider: string;
  status: "read_only_api_available" | "spot_trading_preflight_available" | "official_partner_integration_required" | "adapter_not_implemented";
  connectionMode: "read_only_api_key" | "spot_api_key" | "official_partner_authorization" | "not_available";
  supportedScopes: string[];
  explanation: string;
};

/**
 * Capability declarations are deliberately conservative: only Coins.ph has
 * an implemented read-only adapter. Maya and GCash stay unavailable until
 * an approved, product-specific partner API is verified and implemented.
 */
export function getFinancialProviderReadiness(): FinancialProviderReadiness[] {
  return [
    {
      provider: "coinsph",
      status: "spot_trading_preflight_available",
      connectionMode: "spot_api_key",
      supportedScopes: ["balances", "trade_prepare"],
      explanation: "Read-only balances and a Spot-only limit-order preflight adapter are implemented. Exact-order confirmation is required; live submission remains feature-flagged off. Transfers and withdrawals are not supported."
    },
    {
      provider: "maya",
      status: "official_partner_integration_required",
      connectionMode: "official_partner_authorization",
      supportedScopes: [],
      explanation: "Public Maya APIs document merchant payments, remittance, and money movement, not a verified consumer Maya Crypto trading API. Crypto trading remains disabled pending written partner approval and product-specific API documentation."
    },
    {
      provider: "gcash",
      status: "official_partner_integration_required",
      connectionMode: "official_partner_authorization",
      supportedScopes: [],
      explanation: "GCash exposes selected-partner APIs, but no public GCrypto trading API specification has been verified. Consumer wallet and GCrypto trading remain disabled pending written partner approval and product-specific API documentation."
    },
    ...["binance", "bybit", "okx", "kraken", "coinbase", "interactive-brokers", "etoro"].map(provider => ({
      provider,
      status: "adapter_not_implemented" as const,
      connectionMode: "not_available" as const,
      supportedScopes: [],
      explanation: "A dedicated provider adapter and verified authorization configuration are not enabled."
    }))
  ];
}


function reply(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff"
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
async function hash(value: string): Promise<string> {
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function key(env: Env): Promise<CryptoKey> {
  if (!env.OAUTH_TOKEN_ENCRYPTION_KEY) throw new Error("Encryption key is missing");
  const bytes = decode(env.OAUTH_TOKEN_ENCRYPTION_KEY);
  if (bytes.length !== 32) throw new Error("Encryption key must be 32 bytes");
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encrypt(env: Env, value: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(value));
  return encode(iv) + "." + encode(new Uint8Array(ciphertext));
}
async function decrypt(env: Env, value: string): Promise<string> {
  const [iv, data] = value.split(".");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(iv) }, await key(env), decode(data));
  return new TextDecoder().decode(plain);
}
function configs(env: Env): ProviderMap {
  if (!env.OAUTH_PROVIDER_CONFIG) return {};
  try {
    const parsed = JSON.parse(env.OAUTH_PROVIDER_CONFIG) as ProviderMap;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed;
  } catch {
    // A malformed operator secret must disable linking, not break account listing or the Worker.
    return {};
  }
}
export async function readBoundedOAuthJson(response: Response, maxBytes = 32 * 1024): Promise<Record<string, unknown>> {
  const declared = Number(response.headers.get("content-length") || "0");
  if (Number.isFinite(declared) && declared > maxBytes) throw new Error("OAuth response is too large");
  if (!response.body) throw new Error("OAuth response body is missing");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("OAuth response is too large");
      }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("OAuth response must be a JSON object");
    return parsed as Record<string, unknown>;
  } catch (error) {
    try { await reader.cancel(); } catch {}
    throw error;
  }
}

export function getOAuthTokenExpiry(expiresIn: unknown, now = Date.now()): string | null {
  if (expiresIn === undefined || expiresIn === null) return null;
  if (typeof expiresIn !== "number" || !Number.isFinite(expiresIn) || expiresIn <= 0 || expiresIn > 315360000) {
    throw new Error("Invalid token expiry");
  }
  const expiry = new Date(now + expiresIn * 1000);
  if (!Number.isFinite(expiry.getTime())) throw new Error("Invalid token expiry");
  return expiry.toISOString();
}

export async function revokeOAuthTokens(
  endpoint: string,
  clientId: string,
  clientSecret: string,
  tokens: string[],
  request: typeof fetch = fetch
): Promise<boolean> {
  const uniqueTokens = [...new Set(tokens.filter(token => typeof token === "string" && token.length > 0 && token.length <= 20000))];
  if (!uniqueTokens.length) return false;
  let allRevoked = true;
  for (const token of uniqueTokens) {
    try {
      const response = await request(endpoint, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ token, client_id: clientId, client_secret: clientSecret }),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) allRevoked = false;
    } catch { allRevoked = false; }
  }
  return allRevoked;
}

export function isValidOAuthProviderConfig(c: ProviderConfig): boolean {
  try {
    if (!c || typeof c.clientId !== "string" || !c.clientId || c.clientId.length > 500 ||
        typeof c.clientSecret !== "string" || !c.clientSecret || c.clientSecret.length > 4000 ||
        !Array.isArray(c.scopes) || !c.scopes.length || c.scopes.length > 30) return false;
    for (const value of [c.authorizeUrl, c.tokenUrl, c.userInfoUrl, ...(c.revocationUrl === undefined ? [] : [c.revocationUrl])]) {
      const endpoint = new URL(value);
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) return false;
    }
    if (c.maxAccounts !== undefined && (!Number.isInteger(c.maxAccounts) || c.maxAccounts < 1 || c.maxAccounts > 100)) return false;
    return c.scopes.every(s => typeof s === "string" && s.trim().length > 0 && s.length <= 150);
  } catch { return false; }
}
async function requireOwner(request: Request, env: Env): Promise<string | Response> {
  const owner = await requireSessionOwner(request, env);
  return owner instanceof Response ? reply({ error: "Sign in to EPLER AI first." }, owner.status) : owner.ownerId;
}

export async function handleConnectionRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/connections")) return reply({ error: "Not found." }, 404);
  if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) return reply({ error: "Method not allowed." }, 405);
  if (!env.MEDIA_DB) return reply({ error: "Secure account storage is not configured. No connection was made." }, 503);

  if (url.pathname === "/api/connections/callback" && request.method === "GET") {
    const state = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
    if (!state || !code || state.length > 256 || code.length > 4096) return reply({ error: "OAuth response is incomplete." }, 400);
    const now = new Date().toISOString(), stateHash = await hash(state);
    const tx = await env.MEDIA_DB.prepare("SELECT owner_id,provider,redirect_uri,pkce_verifier_ciphertext FROM oauth_connection_states WHERE state_hash=? AND consumed_at IS NULL AND expires_at>? LIMIT 1")
      .bind(stateHash, now).first<{ owner_id: string; provider: string; redirect_uri: string; pkce_verifier_ciphertext: string }>();
    if (!tx) return reply({ error: "This sign-in request expired or was already used. Start again." }, 400);
    const used = await env.MEDIA_DB.prepare("UPDATE oauth_connection_states SET consumed_at=? WHERE state_hash=? AND consumed_at IS NULL AND expires_at>?")
      .bind(now, stateHash, now).run();
    if (!used.meta.changes) return reply({ error: "This sign-in request was already used." }, 409);
    try {
      const config = configs(env)[tx.provider];
      if (!supportsGenericOAuthFlow(tx.provider) || !config || !isValidOAuthProviderConfig(config)) throw new Error("Provider configuration unavailable");
      const verifier = await decrypt(env, tx.pkce_verifier_ciphertext);
      const tokenRes = await fetch(config.tokenUrl, {
        method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: new URLSearchParams({ grant_type: "authorization_code", code, redirect_uri: tx.redirect_uri, client_id: config.clientId, client_secret: config.clientSecret, code_verifier: verifier }),
        signal: AbortSignal.timeout(10000)
      });
      if (!tokenRes.ok) throw new Error("Token exchange failed");
      const token = await readBoundedOAuthJson(tokenRes);
      if (typeof token.access_token !== "string" || !token.access_token || token.access_token.length > 20000) throw new Error("Invalid access token");
      if (token.refresh_token !== undefined && (typeof token.refresh_token !== "string" || token.refresh_token.length > 20000)) throw new Error("Invalid refresh token");
      const profileRes = await fetch(config.userInfoUrl, { headers: { authorization: "Bearer " + token.access_token, accept: "application/json" }, signal: AbortSignal.timeout(10000) });
      if (!profileRes.ok) throw new Error("Identity verification failed");
      const profile = await readBoundedOAuthJson(profileRes);
      const accountId = String(profile.id ?? profile.sub ?? profile.user_id ?? "").trim();
      if (!accountId || accountId.length > 200) throw new Error("Stable account ID missing");
      const maximum = Number.isInteger(config.maxAccounts) && config.maxAccounts! > 0 ? config.maxAccounts! : 3;
      const connectionId = crypto.randomUUID();
      const vault = await encrypt(env, JSON.stringify({ accessToken: token.access_token, refreshToken: typeof token.refresh_token === "string" ? token.refresh_token : null }));
      const label = String(profile.name ?? profile.email ?? profile.username ?? accountId).slice(0, 120);
      const expires = getOAuthTokenExpiry(token.expires_in);
      // Enforce the provider limit in the same SQLite statement as the insert/upsert.
      // This avoids two concurrent OAuth callbacks both passing a stale COUNT check.
      const saved = await env.MEDIA_DB.prepare("INSERT INTO connected_accounts (connection_id,owner_id,provider,account_id,account_label,token_vault_reference,scopes_json,status,connected_at,updated_at,token_ciphertext,token_expires_at) SELECT ?,?,?,?,?,?,?, 'connected',?,?,?,? WHERE EXISTS (SELECT 1 FROM connected_accounts WHERE owner_id=? AND provider=? AND account_id=?) OR (SELECT COUNT(*) FROM connected_accounts WHERE owner_id=? AND provider=? AND status IN ('connected','needs_reauthorization')) < ? ON CONFLICT(owner_id,provider,account_id) DO UPDATE SET account_label=excluded.account_label,token_vault_reference=excluded.token_vault_reference,scopes_json=excluded.scopes_json,status='connected',updated_at=excluded.updated_at,token_ciphertext=excluded.token_ciphertext,token_expires_at=excluded.token_expires_at")
        .bind(connectionId, tx.owner_id, tx.provider, accountId, label, "encrypted-d1:" + connectionId, JSON.stringify(config.scopes), now, now, vault, expires, tx.owner_id, tx.provider, accountId, tx.owner_id, tx.provider, maximum).run();
      if (!saved.meta.changes) throw new Error("Provider account limit reached");
      const stored = await env.MEDIA_DB.prepare("SELECT connection_id FROM connected_accounts WHERE owner_id=? AND provider=? AND account_id=?")
        .bind(tx.owner_id, tx.provider, accountId).first<{ connection_id: string }>();
      if (!stored) throw new Error("Connected account could not be verified");
      return reply({ connected: true, provider: tx.provider, account: { connectionId: stored.connection_id, accountId, label, status: "connected" }, note: "Linking does not grant permission to read private data, send messages, or publish." });
    } catch (error) {
      console.error("OAuth callback failed:", error instanceof Error ? error.message : "unknown");
      return reply({ error: "Authorization could not be completed. No connected account was confirmed." }, 502);
    }
  }

  const owner = await requireOwner(request, env);
  if (owner instanceof Response) return owner;
  if (url.pathname === "/api/connections" && request.method === "GET") {
    const rows = await env.MEDIA_DB.prepare("SELECT connection_id,provider,account_id,account_label,scopes_json,status,connected_at,updated_at,token_expires_at FROM connected_accounts WHERE owner_id=? AND status!='disconnected' ORDER BY provider,connected_at DESC")
      .bind(owner).all();
    const providerConfig = configs(env);
    const readyProviders = Object.entries(providerConfig)
      .filter(([provider, config]) => supportsGenericOAuthFlow(provider) && isValidOAuthProviderConfig(config));
    const providerAccountLimits = Object.fromEntries(readyProviders
      .map(([provider, config]) => [provider, config.maxAccounts ?? 3]));
    const coinsphEgressReady = env.COINSPH_EGRESS_IP_VERIFIED === "true";
    const financialProviderStatus = getFinancialProviderReadiness().map(item => item.provider === "coinsph" && !coinsphEgressReady
      ? { ...item, connectionReady: false, explanation: item.explanation + " Connection is blocked because Coins.ph requires a whitelisted stable egress IP and EPLER AI has not verified one." }
      : { ...item, connectionReady: item.provider === "coinsph" ? coinsphEgressReady : false });
    return reply({
      accounts: (rows.results || []).map((r: Record<string, unknown>) => ({ ...r, scopes: JSON.parse(String(r.scopes_json || "[]")) })),
      configuredProviders: readyProviders.map(([provider]) => provider),
      financialApiProviders: env.OAUTH_TOKEN_ENCRYPTION_KEY ? ["binance", "bybit", ...(coinsphEgressReady ? ["coinsph"] : [])] : [],
      financialProviderStatus,
      providerAccountLimits, defaultAccountLimit: 3
    });
  }
  const start = url.pathname.match(/^\/api\/connections\/([a-z0-9-]+)\/start$/);
  if (start && request.method === "POST") {
    const provider = start[1], config = configs(env)[provider];
    if (!isConnectedProvider(provider)) return reply({ error: "Unsupported provider." }, 404);
    if (!supportsGenericOAuthFlow(provider)) return reply({ error: "This financial provider requires its dedicated, reviewed API authorization adapter. Generic OAuth is disabled for safety." }, 503);
    if (!config || !isValidOAuthProviderConfig(config)) return reply({ error: "Official OAuth credentials and endpoints are not configured for this provider." }, 503);
    const redirectUri = new URL("/api/connections/callback", url.origin).toString();
    const state = encode(crypto.getRandomValues(new Uint8Array(32)));
    const verifier = encode(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    const now = new Date(), expires = new Date(now.getTime() + 10 * 60 * 1000).toISOString();
    // Bound transaction-table growth without touching still-valid sign-in attempts.
    await env.MEDIA_DB.prepare("DELETE FROM oauth_connection_states WHERE expires_at<=? OR consumed_at IS NOT NULL")
      .bind(now.toISOString()).run();
    await env.MEDIA_DB.prepare("INSERT INTO oauth_connection_states (state_hash,owner_id,provider,pkce_verifier_ciphertext,redirect_uri,created_at,expires_at) VALUES (?,?,?,?,?,?,?)")
      .bind(await hash(state), owner, provider, await encrypt(env, verifier), redirectUri, now.toISOString(), expires).run();
    const auth = new URL(config.authorizeUrl);
    auth.searchParams.set("response_type", "code"); auth.searchParams.set("client_id", config.clientId);
    auth.searchParams.set("redirect_uri", redirectUri); auth.searchParams.set("scope", config.scopes.join(" "));
    auth.searchParams.set("state", state); auth.searchParams.set("code_challenge", challenge); auth.searchParams.set("code_challenge_method", "S256");
    return reply({ authorizationUrl: auth.toString(), expiresAt: expires, provider, note: "Continue on the provider's official sign-in page. EPLER AI never asks for your password." });
  }
  const refresh = url.pathname.match(/^\/api\/connections\/([0-9a-f-]{36})\/refresh$/i);
  if (refresh && request.method === "POST") {
    const account = await env.MEDIA_DB.prepare("SELECT provider,account_id,token_ciphertext,status FROM connected_accounts WHERE connection_id=? AND owner_id=? AND status IN ('connected','needs_reauthorization')")
      .bind(refresh[1], owner).first<{ provider:string; account_id:string; token_ciphertext:string|null; status:string }>();
    if (!account || !account.token_ciphertext) return reply({ error: "Connected account credentials are unavailable. Reconnect this account." }, 404);
    const config = configs(env)[account.provider];
    if (!config || !isValidOAuthProviderConfig(config)) return reply({ error: "Provider OAuth configuration is unavailable." }, 503);
    try {
      const stored = JSON.parse(await decrypt(env, account.token_ciphertext)) as { accessToken?:unknown; refreshToken?:unknown };
      if (typeof stored.refreshToken !== "string" || !stored.refreshToken) return reply({ error: "This provider did not issue a refresh token. Reconnect the account." }, 409);
      const tokenRes = await fetch(config.tokenUrl, {
        method:"POST", headers:{"content-type":"application/x-www-form-urlencoded",accept:"application/json"},
        body:new URLSearchParams({grant_type:"refresh_token",refresh_token:stored.refreshToken,client_id:config.clientId,client_secret:config.clientSecret}),
        signal:AbortSignal.timeout(10000)
      });
      if (!tokenRes.ok) {
        let oauthError = "";
        try { const body=await readBoundedOAuthJson(tokenRes); oauthError=typeof body.error==="string"?body.error:""; } catch {}
        if (oauthError==="invalid_grant" || oauthError==="invalid_token") {
          await env.MEDIA_DB.prepare("UPDATE connected_accounts SET status='needs_reauthorization',updated_at=? WHERE connection_id=? AND owner_id=?")
            .bind(new Date().toISOString(),refresh[1],owner).run();
          return reply({error:"Provider rejected the refresh token. Reconnect this account."},409);
        }
        return reply({error:"The provider could not refresh the account token. Try again later."},502);
      }
      const token=await readBoundedOAuthJson(tokenRes);
      if (typeof token.access_token!=="string" || !token.access_token || token.access_token.length>20000 ||
          (token.refresh_token!==undefined && (typeof token.refresh_token!=="string" || !token.refresh_token || token.refresh_token.length>20000))) {
        return reply({error:"The provider returned an invalid refreshed token."},502);
      }
      const refreshToken=typeof token.refresh_token==="string"?token.refresh_token:stored.refreshToken;
      const encrypted=await encrypt(env,JSON.stringify({accessToken:token.access_token,refreshToken}));
      const now=new Date().toISOString(), expires=getOAuthTokenExpiry(token.expires_in);
      await env.MEDIA_DB.prepare("UPDATE connected_accounts SET token_ciphertext=?,token_vault_reference=?,token_expires_at=?,status='connected',updated_at=? WHERE connection_id=? AND owner_id=?")
        .bind(encrypted,"encrypted-d1:"+refresh[1],expires,now,refresh[1],owner).run();
      return reply({refreshed:true,connectionId:refresh[1],expiresAt:expires});
    } catch (error) {
      console.error("OAuth refresh failed:",error instanceof Error?error.message:"unknown");
      return reply({error:"Token refresh failed. No new credentials were confirmed."},502);
    }
  }

  const rename = url.pathname.match(/^\/api\/connections\/([0-9a-f-]{36})$/i);
  if (rename && request.method === "PATCH") {
    let body: unknown;
    try {
      const raw = await request.text();
      if (raw.length > 2048) return reply({ error: "Request is too large." }, 413);
      body = JSON.parse(raw);
    } catch { return reply({ error: "A valid JSON label is required." }, 400); }
    const label = body && typeof body === "object" ? (body as Record<string, unknown>).label : null;
    if (typeof label !== "string" || !label.trim() || label.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(label)) {
      return reply({ error: "Account labels must be 1–80 printable characters." }, 400);
    }
    const result = await env.MEDIA_DB.prepare("UPDATE connected_accounts SET account_label=?,updated_at=? WHERE connection_id=? AND owner_id=? AND status!='disconnected'")
      .bind(label.trim(), new Date().toISOString(), rename[1], owner).run();
    if (!result.meta.changes) return reply({ error: "Connected account not found." }, 404);
    return reply({ renamed: true, connectionId: rename[1], label: label.trim() });
  }

  const disconnect = url.pathname.match(/^\/api\/connections\/([0-9a-f-]{36})$/i);
  if (disconnect && request.method === "DELETE") {
    const row = await env.MEDIA_DB.prepare("SELECT provider,account_id,token_ciphertext FROM connected_accounts WHERE connection_id=? AND owner_id=? AND status!='disconnected'")
      .bind(disconnect[1], owner).first<{ provider: string; account_id: string; token_ciphertext: string | null }>();
    if (!row) return reply({ error: "Connected account not found." }, 404);
    const now = new Date().toISOString();
    await env.MEDIA_DB.batch([
      env.MEDIA_DB.prepare("UPDATE connected_accounts SET status='disconnected',token_ciphertext=NULL,token_vault_reference='',updated_at=? WHERE connection_id=? AND owner_id=?").bind(now, disconnect[1], owner),
      env.MEDIA_DB.prepare("UPDATE app_permissions SET status='revoked',permission_version=permission_version+1,revoked_at=?,updated_at=? WHERE owner_id=? AND provider=? AND account_id=? AND status IN ('approved','pending')").bind(now, now, owner, row.provider, row.account_id),
      env.MEDIA_DB.prepare("UPDATE app_permission_tasks SET status='cancelled',updated_at=? WHERE owner_id=? AND permission_id IN (SELECT permission_id FROM app_permissions WHERE owner_id=? AND provider=? AND account_id=? AND status='revoked') AND status='running'").bind(now, owner, owner, row.provider, row.account_id)
    ]);
    // RFC 7009 revocation is opt-in per provider. Local disconnect always succeeds first.
    let providerRevocation: "confirmed" | "not_configured" | "failed" = "not_configured";
    const config = configs(env)[row.provider];
    if (!FINANCIAL_PROVIDER_IDS.has(row.provider) && row.token_ciphertext && config?.revocationUrl && isValidOAuthProviderConfig(config)) {
      try {
        const stored = JSON.parse(await decrypt(env, row.token_ciphertext)) as { accessToken?: unknown; refreshToken?: unknown };
        const tokens = [stored.refreshToken, stored.accessToken].filter((value): value is string =>
          typeof value === "string" && value.length > 0 && value.length <= 20000);
        providerRevocation = await revokeOAuthTokens(config.revocationUrl, config.clientId, config.clientSecret, tokens)
          ? "confirmed" : "failed";
      } catch { providerRevocation = "failed"; }
    }
    const financialKey = FINANCIAL_PROVIDER_IDS.has(row.provider);
    return reply({ disconnected: true, connectionId: disconnect[1], providerRevocation,
      note: financialKey
        ? "The encrypted API key was erased locally and EPLER AI permissions were revoked. Also delete this API key in the exchange security settings; EPLER AI cannot revoke exchange API keys automatically."
        : providerRevocation === "confirmed"
          ? "Local credentials erased, permissions revoked, and the provider accepted the token-revocation request."
          : "Local credentials erased and permissions revoked. If provider-side revocation is unavailable or failed, remove EPLER AI from the provider's connected-app settings." });
  }
  return reply({ error: "Connection route not found." }, 404);
}
