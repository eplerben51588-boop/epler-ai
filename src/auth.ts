import type { Env } from "./types";

const COOKIE = "__Host-epler_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
// Cloudflare Workers WebCrypto currently rejects PBKDF2 iteration counts above 100,000.
// Keep the hash format versioned by its stored iteration count for future upgrades.
const PASSWORD_ITERATIONS = 100_000;
const MAX_BODY = 4096;

export function isValidOwnerPassword(password: string): boolean {
  return typeof password === "string" && password.length >= 12 && password.length <= 128;
}
export function isValidPasswordChange(currentPassword: string, newPassword: string): boolean {
  return currentPassword.length > 0 && isValidOwnerPassword(newPassword) && currentPassword !== newPassword;
}
export function isSameOriginRequest(request: Request): boolean {
  const url = new URL(request.url);
  return url.protocol === "https:" && request.headers.get("origin") === url.origin;
}

function reply(data: unknown, status = 200, headers: HeadersInit = {}): Response {
  const h = new Headers(headers);
  h.set("content-type", "application/json; charset=utf-8");
  h.set("cache-control", "no-store");
  h.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers: h });
}
function encode(bytes: Uint8Array): string {
  let raw = ""; for (const b of bytes) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function decode(value: string): Uint8Array {
  const raw = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function digest(value: string): Promise<string> {
  return encode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function derivePassword(password: string, salt: Uint8Array): Promise<string> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS }, material, 256);
  return encode(new Uint8Array(bits));
}
function constantTimeEqual(a: string, b: string): boolean {
  const aa = new TextEncoder().encode(a), bb = new TextEncoder().encode(b);
  let diff = aa.length ^ bb.length;
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) diff |= (aa[i] || 0) ^ (bb[i] || 0);
  return diff === 0;
}
function cookie(value: string, maxAge: number): string {
  return COOKIE + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=" + maxAge;
}
function getCookie(request: Request): string | null {
  const header = request.headers.get("cookie") || "";
  for (const item of header.split(";")) {
    const [name, ...rest] = item.trim().split("=");
    if (name === COOKIE) return rest.join("=") || null;
  }
  return null;
}
async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get("content-length") || "0");
  if (declared > MAX_BODY || !request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      total += part.value.byteLength;
      if (total > MAX_BODY) { await reader.cancel(); return null; }
      chunks.push(part.value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch {
    try { await reader.cancel(); } catch {}
    return null;
  }
}
async function createSession(db: D1Database, ownerId: string): Promise<{ token: string; expiresAt: string }> {
  await db.prepare("DELETE FROM auth_sessions WHERE expires_at<=?").bind(new Date().toISOString()).run();
  const token = encode(crypto.getRandomValues(new Uint8Array(32)));
  const now = new Date(), expires = new Date(now.getTime() + SESSION_SECONDS * 1000);
  await db.prepare("INSERT INTO auth_sessions (session_id, owner_id, token_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), ownerId, await digest(token), now.toISOString(), expires.toISOString()).run();
  return { token, expiresAt: expires.toISOString() };
}

export function isValidLogoutPushToken(value: unknown): value is string {
  return typeof value === "string" && value.length >= 20 && value.length <= 4096 &&
    !/[\s\u0000-\u001f\u007f]/.test(value);
}

export async function requireSessionOwner(request: Request, env: Env): Promise<{ ownerId: string } | Response> {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin !== requestUrl.origin) return reply({ error: "A same-origin request is required." }, 403);
  if (origin && origin !== requestUrl.origin) return reply({ error: "Cross-origin request denied." }, 403);
  if (!env.MEDIA_DB) return reply({ error: "Private storage is unavailable." }, 503);
  const token = getCookie(request);
  // Session tokens are 32 random bytes encoded as unpadded base64url (43 chars).
  // Reject malformed values before hashing or querying D1.
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return reply({ error: "Sign in to EPLER AI first." }, 401);
  const row = await env.MEDIA_DB.prepare(
    "SELECT s.owner_id FROM auth_sessions s JOIN auth_users u ON u.user_id=s.owner_id WHERE s.token_hash=? AND s.expires_at>? LIMIT 1"
  ).bind(await digest(token), new Date().toISOString()).first<{ owner_id: string }>();
  if (!row) return reply({ error: "Your session expired. Sign in again." }, 401);
  return { ownerId: row.owner_id };
}

export async function handleAuthRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (!url.pathname.startsWith("/api/auth/")) return reply({ error: "Not found." }, 404);
  if (!env.MEDIA_DB) return reply({ error: "Authentication storage is unavailable." }, 503);

  if (url.pathname === "/api/auth/session" && request.method === "GET") {
    const owner = await requireSessionOwner(request, env);
    if (owner instanceof Response) return reply({ authenticated: false }, 200);
    const user = await env.MEDIA_DB.prepare("SELECT email FROM auth_users WHERE user_id=?").bind(owner.ownerId).first<{ email: string }>();
    return reply({ authenticated: true, email: user?.email || null });
  }

  if (url.pathname === "/api/auth/sessions" && request.method === "GET") {
    const owner = await requireSessionOwner(request, env);
    if (owner instanceof Response) return owner;
    const token = getCookie(request);
    if (!token) return reply({ error: "Sign in to EPLER AI first." }, 401);
    const current = await env.MEDIA_DB.prepare("SELECT session_id FROM auth_sessions WHERE token_hash=? AND owner_id=? AND expires_at>? LIMIT 1")
      .bind(await digest(token), owner.ownerId, new Date().toISOString()).first<{ session_id: string }>();
    if (!current) return reply({ error: "Your session expired. Sign in again." }, 401);
    const result = await env.MEDIA_DB.prepare(
      "SELECT session_id, created_at, expires_at FROM auth_sessions WHERE owner_id=? AND expires_at>? ORDER BY created_at DESC LIMIT 50"
    ).bind(owner.ownerId, new Date().toISOString()).all<{ session_id: string; created_at: string; expires_at: string }>();
    return reply({ sessions: (result.results || []).map(session => ({
      sessionId: session.session_id, createdAt: session.created_at, expiresAt: session.expires_at,
      current: session.session_id === current.session_id
    })) });
  }

  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  if (!isSameOriginRequest(request)) return reply({ error: "A secure same-origin request is required." }, 403);

  if (url.pathname === "/api/auth/logout") {
    const token = getCookie(request);
    const body = await readBody(request);
    const pushToken = isValidLogoutPushToken(body?.pushToken) ? body.pushToken : null;
    let pushTokenUnregistered = false;
    if (token) {
      const tokenHash = await digest(token);
      if (pushToken) {
        // Push cleanup is best-effort: lookup or deletion failures must never
        // prevent the owner from revoking the login session.
        try {
          const session = await env.MEDIA_DB.prepare("SELECT owner_id FROM auth_sessions WHERE token_hash=? AND expires_at>? LIMIT 1")
            .bind(tokenHash, new Date().toISOString()).first<{ owner_id: string }>();
          if (session?.owner_id) {
            await env.MEDIA_DB.prepare("DELETE FROM market_alert_push_devices WHERE device_token=? AND owner_id=?")
              .bind(pushToken, session.owner_id).run();
            pushTokenUnregistered = true;
          }
        } catch { /* Session revocation must still proceed. */ }
      }
      await env.MEDIA_DB.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(tokenHash).run();
    }
    return reply({ loggedOut: true, pushTokenUnregistered }, 200, { "set-cookie": cookie("", 0) });
  }

  if (url.pathname === "/api/auth/bootstrap") {
    if (!env.BOOTSTRAP_SETUP_KEY || env.BOOTSTRAP_SETUP_KEY.length < 32 || env.BOOTSTRAP_SETUP_KEY.length > 256) {
      return reply({ error: "First-owner setup is locked until the owner configures a strong one-time bootstrap secret in Worker settings." }, 503);
    }
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await digest("bootstrap-ip:" + ip);
    const bootstrapNow = new Date(), windowStart = new Date(bootstrapNow.getTime() - 15 * 60 * 1000).toISOString();
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE window_started_at<=?").bind(windowStart).run();
    const supplied = request.headers.get("x-epler-setup-key") || "";
    if (supplied.length > 256 || !constantTimeEqual(supplied, env.BOOTSTRAP_SETUP_KEY)) {
      const attempt = await env.MEDIA_DB.prepare(
        "INSERT INTO auth_login_limits (ip_hash,failures,window_started_at,updated_at) VALUES (?,1,?,?) " +
        "ON CONFLICT(ip_hash) DO UPDATE SET " +
        "failures=CASE WHEN auth_login_limits.window_started_at<=? THEN 1 ELSE auth_login_limits.failures+1 END," +
        "window_started_at=CASE WHEN auth_login_limits.window_started_at<=? THEN excluded.window_started_at ELSE auth_login_limits.window_started_at END," +
        "updated_at=excluded.updated_at RETURNING failures"
      ).bind(ipHash, bootstrapNow.toISOString(), bootstrapNow.toISOString(), windowStart, windowStart)
        .first<{ failures: number }>();
      if ((attempt?.failures || 0) >= 8) {
        return reply({ error: "Too many setup attempts. Wait 15 minutes and try again." }, 429);
      }
      return reply({ error: "Setup authorization failed." }, 403);
    }
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE ip_hash=?").bind(ipHash).run();
    const body = await readBody(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 ||
        !isValidOwnerPassword(password)) {
      return reply({ error: "Use a valid email and a password of 12–128 characters." }, 400);
    }
    const userId = crypto.randomUUID(), now = new Date().toISOString();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const passwordHash = "pbkdf2-sha256$" + PASSWORD_ITERATIONS + "$" + encode(salt) + "$" + await derivePassword(password, salt);
    try {
      await env.MEDIA_DB.batch([
        env.MEDIA_DB.prepare("UPDATE auth_setup SET completed_at=? WHERE setup_id='primary' AND completed_at IS NULL AND NOT EXISTS (SELECT 1 FROM auth_users)")
          .bind(now),
        env.MEDIA_DB.prepare("INSERT INTO auth_users (user_id,email,password_hash,created_at,updated_at) SELECT ?,?,?,?,? WHERE changes()=1")
          .bind(userId, email, passwordHash, now, now)
      ]);
      const created = await env.MEDIA_DB.prepare("SELECT user_id FROM auth_users WHERE email=?").bind(email).first<{ user_id: string }>();
      if (!created || created.user_id !== userId) return reply({ error: "Initial owner is already registered. Use sign in." }, 409);
      const session = await createSession(env.MEDIA_DB, userId);
      return reply({ authenticated: true, email, note: "Initial owner account created. Save your password securely; self-service password recovery is not configured yet." }, 201,
        { "set-cookie": cookie(session.token, SESSION_SECONDS) });
    } catch {
      return reply({ error: "Owner registration could not be completed. The first-owner setup may already have been claimed." }, 409);
    }
  }

  if (url.pathname === "/api/auth/login") {
    const body = await readBody(request);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (!email || email.length > 254 || password.length > 128) return reply({ error: "Enter your email and password." }, 400);
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await digest("ip:" + ip);
    const accountHash = await digest("email:" + email);
    const now = new Date(), windowStart = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE window_started_at<=?").bind(windowStart).run();
    const recordAttempt = (key: string) => env.MEDIA_DB!.prepare(
      "INSERT INTO auth_login_limits (ip_hash,failures,window_started_at,updated_at) VALUES (?,1,?,?) " +
      "ON CONFLICT(ip_hash) DO UPDATE SET " +
      "failures=CASE WHEN auth_login_limits.window_started_at<=? THEN 1 ELSE auth_login_limits.failures+1 END," +
      "window_started_at=CASE WHEN auth_login_limits.window_started_at<=? THEN excluded.window_started_at ELSE auth_login_limits.window_started_at END," +
      "updated_at=excluded.updated_at RETURNING failures"
    ).bind(key, now.toISOString(), now.toISOString(), windowStart, windowStart).first<{ failures: number }>();
    const ipAttempt = await recordAttempt(ipHash);
    const accountAttempt = await recordAttempt(accountHash);
    if ((ipAttempt?.failures || 0) >= 8 || (accountAttempt?.failures || 0) >= 8) {
      return reply({ error: "Too many sign-in attempts. Wait 15 minutes and try again." }, 429);
    }
    const user = await env.MEDIA_DB.prepare("SELECT user_id,password_hash FROM auth_users WHERE email=? LIMIT 1")
      .bind(email).first<{ user_id: string; password_hash: string }>();
    let valid = false;
    try {
      if (user) {
        const [scheme, iterations, saltText, stored] = user.password_hash.split("$");
        if (scheme === "pbkdf2-sha256" && Number(iterations) === PASSWORD_ITERATIONS && saltText && stored) {
          valid = constantTimeEqual(await derivePassword(password, decode(saltText)), stored);
        } else {
          await derivePassword(password, new Uint8Array(16));
        }
      } else {
        // Keep unknown-email responses closer in cost to wrong-password responses.
        await derivePassword(password, new Uint8Array(16));
      }
    } catch { valid = false; }
    if (!valid) {
      return reply({ error: "Email or password is incorrect." }, 401);
    }
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE ip_hash IN (?,?)").bind(ipHash, accountHash).run();
    const session = await createSession(env.MEDIA_DB, user!.user_id);
    return reply({ authenticated: true }, 200, { "set-cookie": cookie(session.token, SESSION_SECONDS) });
  }

  if (url.pathname === "/api/auth/sessions/revoke") {
    const owner = await requireSessionOwner(request, env);
    if (owner instanceof Response) return owner;
    const token = getCookie(request);
    const body = await readBody(request);
    const sessionId = typeof body?.sessionId === "string" && /^[0-9a-f-]{36}$/i.test(body.sessionId) ? body.sessionId : "";
    if (!sessionId) return reply({ error: "Choose a valid session to revoke." }, 400);
    const current = token ? await env.MEDIA_DB.prepare(
      "SELECT session_id FROM auth_sessions WHERE token_hash=? AND owner_id=? AND expires_at>? LIMIT 1"
    ).bind(await digest(token), owner.ownerId, new Date().toISOString()).first<{ session_id: string }>() : null;
    if (!current) return reply({ error: "Your session expired. Sign in again." }, 401);
    if (sessionId === current.session_id) return reply({ error: "Use Sign out to end your current session." }, 400);
    const result = await env.MEDIA_DB.prepare("DELETE FROM auth_sessions WHERE session_id=? AND owner_id=?")
      .bind(sessionId, owner.ownerId).run();
    if (!(result.meta?.changes || 0)) return reply({ error: "Session not found or already revoked." }, 404);
    return reply({ revoked: true, sessionId });
  }

  if (url.pathname === "/api/auth/password") {
    const owner = await requireSessionOwner(request, env);
    if (owner instanceof Response) return owner;
    const body = await readBody(request);
    const currentPassword = typeof body?.currentPassword === "string" ? body.currentPassword : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    if (!isValidPasswordChange(currentPassword, newPassword)) {
      return reply({ error: "Enter your current password and a new password of 12–128 characters." }, 400);
    }
    // Password changes verify the current password with an expensive PBKDF2
    // operation. Apply the same bounded 15-minute protection as sign-in so a
    // stolen session cannot trigger unlimited guesses or CPU-heavy attempts.
    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const ipHash = await digest("password-change-ip:" + ip);
    const accountHash = await digest("password-change-owner:" + owner.ownerId);
    const attemptNow = new Date();
    const windowStart = new Date(attemptNow.getTime() - 15 * 60 * 1000).toISOString();
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE window_started_at<=?").bind(windowStart).run();
    const recordPasswordChangeAttempt = (key: string) => env.MEDIA_DB!.prepare(
      "INSERT INTO auth_login_limits (ip_hash,failures,window_started_at,updated_at) VALUES (?,1,?,?) " +
      "ON CONFLICT(ip_hash) DO UPDATE SET " +
      "failures=CASE WHEN auth_login_limits.window_started_at<=? THEN 1 ELSE auth_login_limits.failures+1 END," +
      "window_started_at=CASE WHEN auth_login_limits.window_started_at<=? THEN excluded.window_started_at ELSE auth_login_limits.window_started_at END," +
      "updated_at=excluded.updated_at RETURNING failures"
    ).bind(key, attemptNow.toISOString(), attemptNow.toISOString(), windowStart, windowStart)
      .first<{ failures: number }>();
    const ipAttempt = await recordPasswordChangeAttempt(ipHash);
    const accountAttempt = await recordPasswordChangeAttempt(accountHash);
    if ((ipAttempt?.failures || 0) >= 8 || (accountAttempt?.failures || 0) >= 8) {
      return reply({ error: "Too many password-change attempts. Wait 15 minutes and try again." }, 429);
    }
    const user = await env.MEDIA_DB.prepare("SELECT password_hash FROM auth_users WHERE user_id=?")
      .bind(owner.ownerId).first<{ password_hash: string }>();
    let valid = false;
    try {
      if (user) {
        const [scheme, iterations, saltText, stored] = user.password_hash.split("$");
        if (scheme === "pbkdf2-sha256" && Number(iterations) === PASSWORD_ITERATIONS && saltText && stored) {
          valid = constantTimeEqual(await derivePassword(currentPassword, decode(saltText)), stored);
        }
      }
    } catch { valid = false; }
    if (!valid) return reply({ error: "Current password is incorrect." }, 401);
    await env.MEDIA_DB.prepare("DELETE FROM auth_login_limits WHERE ip_hash IN (?,?)").bind(ipHash, accountHash).run();
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const passwordHash = "pbkdf2-sha256$" + PASSWORD_ITERATIONS + "$" + encode(salt) + "$" + await derivePassword(newPassword, salt);
    const now = new Date().toISOString();
    await env.MEDIA_DB.batch([
      env.MEDIA_DB.prepare("UPDATE auth_users SET password_hash=?, updated_at=? WHERE user_id=?")
        .bind(passwordHash, now, owner.ownerId),
      env.MEDIA_DB.prepare("DELETE FROM auth_sessions WHERE owner_id=?").bind(owner.ownerId)
    ]);
    const session = await createSession(env.MEDIA_DB, owner.ownerId);
    return reply({ passwordChanged: true, sessionsRevoked: true }, 200,
      { "set-cookie": cookie(session.token, SESSION_SECONDS) });
  }

  return reply({ error: "Authentication route not found." }, 404);
}
