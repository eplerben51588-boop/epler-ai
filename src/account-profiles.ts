import { verifyAccessIdentity } from "./access";
import type { Env } from "./types";

const PROVIDERS = new Set(["facebook","youtube","instagram","threads","tiktok","gmail","outlook"]);
const HOSTS: Record<string, string[]> = {
  facebook: ["facebook.com","www.facebook.com"],
  youtube: ["youtube.com","www.youtube.com"],
  instagram: ["instagram.com","www.instagram.com"],
  threads: ["threads.com","www.threads.com"],
  tiktok: ["tiktok.com","www.tiktok.com"]
};
export interface AccountProfileInput { provider: string; label: string; profileUrl?: string; email?: string; }
export function validateAccountProfileInput(input: AccountProfileInput): string | null {
  const provider=input.provider, label=input.label.trim(), profileUrl=(input.profileUrl||"").trim(), email=(input.email||"").trim().toLowerCase();
  if (!PROVIDERS.has(provider) || !label || label.length>100 || /[\\u0000-\\u001f\\u007f]/.test(label) || (!profileUrl && !email) || (profileUrl && email)) return "Provide a supported provider, printable label, and exactly one profile URL or email address.";
  if (profileUrl) {
    try { const parsed=new URL(profileUrl); if (parsed.protocol!=="https:" || parsed.username || parsed.password || parsed.hash || !(HOSTS[provider]||[]).includes(parsed.hostname)) return "Profile URL must use the official HTTPS domain for that provider."; }
    catch { return "Profile URL must use the official HTTPS domain for that provider."; }
  }
  if (email && (!["gmail","outlook"].includes(provider) || email.length>254 || !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))) return "Provide a valid email address for Gmail or Outlook.";
  return null;
}
function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
}
async function owner(request: Request, env: Env): Promise<string | Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" && request.headers.get("origin") !== url.origin) return json({error:"Same-origin request required."},403);
  if (request.headers.get("origin") && request.headers.get("origin") !== url.origin) return json({error:"Cross-origin request denied."},403);
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return json({error:"Private account storage is not configured."},503);
  const identity = await verifyAccessIdentity(request,env.ACCESS_TEAM_DOMAIN,env.ACCESS_AUD);
  return identity?.sub || json({error:"Sign in through EPLER AI Access first."},401);
}
export async function handleAccountProfileRoutes(request: Request, env: Env, url: URL): Promise<Response> {
  if (url.pathname !== "/api/account-profiles") return json({error:"Not found."},404);
  if (!["GET","POST","DELETE"].includes(request.method)) return json({error:"Method not allowed."},405);
  if (!env.MEDIA_DB) return json({error:"Private account storage is unavailable. Nothing was saved."},503);
  const user = await owner(request,env);
  if (user instanceof Response) return user;
  if (request.method === "GET") {
    const rows = await env.MEDIA_DB.prepare("SELECT profile_id,provider,account_label,profile_url,email_address,status,created_at,updated_at FROM account_profile_references WHERE owner_id=? ORDER BY created_at")
      .bind(user).all();
    return json({profiles:rows.results || []});
  }
  if (request.method === "POST") {
    let body: Record<string,unknown>;
    try {
      const raw=await request.text();
      if (raw.length>4096) return json({error:"Request too large."},413);
      body=JSON.parse(raw);
      if (!body || typeof body!=="object" || Array.isArray(body)) throw new Error();
    } catch { return json({error:"A valid JSON object is required."},400); }
    const provider=typeof body.provider==="string"?body.provider:"";
    const label=typeof body.label==="string"?body.label.trim():"";
    const profileUrl=typeof body.profileUrl==="string"?body.profileUrl.trim():"";
    const email=typeof body.email==="string"?body.email.trim().toLowerCase():"";
    const validationError=validateAccountProfileInput({provider,label,profileUrl,email});
    if (validationError) return json({error:validationError},400);
    const profileId=crypto.randomUUID(), now=new Date().toISOString();
    await env.MEDIA_DB.prepare("INSERT INTO account_profile_references (profile_id,owner_id,provider,account_label,profile_url,email_address,status,created_at,updated_at) VALUES (?,?,?,?,?,?,'saved_unverified',?,?)")
      .bind(profileId,user,provider,label,profileUrl||null,email||null,now,now).run();
    return json({profile:{profile_id:profileId,provider,account_label:label,profile_url:profileUrl||null,email_address:email||null,status:"saved_unverified",created_at:now,updated_at:now}},201);
  }
  const id=url.searchParams.get("id")||"";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({error:"A valid profile ID is required."},400);
  const result=await env.MEDIA_DB.prepare("DELETE FROM account_profile_references WHERE profile_id=? AND owner_id=?").bind(id,user).run();
  return result.meta.changes?json({deleted:true,profileId:id}):json({error:"Profile reference not found."},404);
}
