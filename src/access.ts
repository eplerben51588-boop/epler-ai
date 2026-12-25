/**
 * Cloudflare Access JWT verification for private EPLER AI media routes.
 * Configure ACCESS_TEAM_DOMAIN (full https URL) and ACCESS_AUD as Worker vars.
 */
interface AccessClaims {
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  nbf?: number;
  email?: string;
}

type AccessJwk = JsonWebKey & { kid?: string; kty?: string };\ninterface JwkSet { keys: AccessJwk[]; }
let cachedKeys: { expiresAt: number; keys: AccessJwk[] } | undefined;

function decodeBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function getSigningKeys(domain: string): Promise<JsonWebKey[]> {
  if (cachedKeys && cachedKeys.expiresAt > Date.now()) return cachedKeys.keys;
  const response = await fetch(new URL("/cdn-cgi/access/certs", domain), {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error("Access signing keys unavailable");
  const set = await response.json() as JwkSet;
  if (!Array.isArray(set.keys) || set.keys.length === 0) throw new Error("Access signing keys invalid");
  cachedKeys = { keys: set.keys, expiresAt: Date.now() + 5 * 60 * 1000 };
  return set.keys;
}

export async function verifyAccessIdentity(request: Request, teamDomain?: string, audience?: string): Promise<AccessClaims | null> {
  if (!teamDomain || !audience) return null;
  let issuer: string;
  try {
    const parsed = new URL(teamDomain);
    if (parsed.protocol !== "https:" || parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    issuer = parsed.origin;
  } catch { return null; }

  const token = request.headers.get("cf-access-jwt-assertion");
  if (!token || token.length > 12_000) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0]))) as { alg?: string; kid?: string };
    const claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1]))) as AccessClaims;
    if (header.alg !== "RS256" || !header.kid || claims.iss !== issuer || !claims.sub) return null;
    const now = Math.floor(Date.now() / 1000);
    if (typeof claims.exp !== "number" || claims.exp <= now || (typeof claims.nbf === "number" && claims.nbf > now + 30)) return null;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audiences.includes(audience)) return null;

    const jwk = (await getSigningKeys(issuer)).find((key) => key.kid === header.kid && key.kty === "RSA");
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signatureValid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    return signatureValid ? claims : null;
  } catch {
    return null;
  }
}
