/** Type definitions for the EPLER AI Worker. */
export interface Env {
  AI: Ai;
  /** Optional routing switch; off by default. */
  AI_MODEL_ROUTING_ENABLED?: string;
  /** Explicit operator confirmation that selected models are free-tier suitable. */
  AI_MODEL_FREE_TIER_REVIEWED?: string;
  AI_MODEL_GENERAL?: string;
  AI_MODEL_REASONING?: string;
  AI_MODEL_CODING?: string;
  AI_MODEL_RESEARCH?: string;
  AI_MODEL_PLANNING?: string;
  ASSETS: { fetch: (request: Request) => Promise<Response> };
  MEDIA_DB?: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  /** Owner-confirmed Cloudflare Workers Free plan; generation stays disabled by default. */
  MEDIA_FREE_PLAN_CONFIRMED?: string;
  /** Explicit owner/operator feature switch; never set automatically. */
  MEDIA_GENERATION_ENABLED?: string;
  /** One-time first-owner setup secret; configure as a Worker secret before initial enrollment. */
  BOOTSTRAP_SETUP_KEY?: string;
  /** Configure as a Cloudflare Worker secret, never as a plain variable. */
  FAL_API_KEY?: string;
  /** Reviewed fal.ai model ID; configure as a non-secret Worker variable. */
  FAL_VIDEO_MODEL?: string;
  /** Runway API key; configure as a Worker secret. */
  RUNWAY_API_KEY?: string;
  /** Replicate API token; configure as a Worker secret. */
  REPLICATE_API_TOKEN?: string;
  /** Reviewed Replicate model owner/name or immutable version hash. */
  REPLICATE_VIDEO_MODEL?: string;
  REPLICATE_VIDEO_VERSION?: string;
  /** Reviewed, non-secret model catalog JSON; do not store API keys here. */
  MEDIA_MODEL_CATALOG_JSON?: string;
  /** JSON provider OAuth config; store as a Worker secret, including client secrets. */
  OAUTH_PROVIDER_CONFIG?: string;
  /** Twelve Data market-data API key; configure as a Worker secret. Never expose it to the browser. */
  TWELVEDATA_API_KEY?: string;
  /** Base64url-encoded 32-byte AES-256-GCM key; configure as a Worker secret. */
  OAUTH_TOKEN_ENCRYPTION_KEY?: string;
  /** Verified stable outbound IP is configured and whitelisted at Coins.ph. Defaults off. */
  COINSPH_EGRESS_IP_VERIFIED?: string;
  /** Explicit second-stage gate for exact-confirmation Coins.ph live Spot orders. Defaults off. */
  COINSPH_LIVE_TRADING_ENABLED?: string;
  /** Separate approval that provider, operational, and security review is complete. Defaults off. */
  COINSPH_LIVE_TRADING_REVIEWED?: string;
  /** Separate gate proving execution-time risk and balance checks are implemented and tested. Defaults off. */
  COINSPH_EXECUTION_RISK_CHECKS_VERIFIED?: string;
  /** Firebase Cloud Messaging project ID; non-secret identifier. */
  FCM_PROJECT_ID?: string;
  /** Firebase service-account email; configure as a Worker variable. */
  FCM_CLIENT_EMAIL?: string;
  /** Firebase service-account PKCS#8 private key; configure as a Worker secret. */
  FCM_PRIVATE_KEY?: string;
}
export interface ChatMessage { role: "system" | "user" | "assistant"; content: string; }
