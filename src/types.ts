/** Type definitions for the EPLER AI Worker. */
export interface Env {
  AI: Ai;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  MEDIA_DB?: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  ACCESS_TEAM_DOMAIN?: string;
  ACCESS_AUD?: string;
  /** Configure as a Cloudflare Worker secret, never as a plain variable. */
  FAL_API_KEY?: string;
  /** Reviewed fal.ai model ID; configure as a non-secret Worker variable. */
  FAL_VIDEO_MODEL?: string;
}
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string; }
