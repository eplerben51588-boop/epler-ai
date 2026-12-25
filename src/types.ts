/**
 * Type definitions for the LLM chat application.
 */

export interface Env {
	/**
	 * Binding for the Workers AI API.
	 */
	AI: Ai;

	/**
	 * Binding for static assets.
	 */
	ASSETS: { fetch: (request: Request) => Promise<Response> };

	/** Optional private media infrastructure; routes fail closed until provisioned. */
	MEDIA_DB?: D1Database;
	MEDIA_BUCKET?: R2Bucket;
	ACCESS_TEAM_DOMAIN?: string;
	ACCESS_AUD?: string;
}

/**
 * Represents a chat message.
 */
export interface ChatMessage {
	role: "system" | "user" | "assistant";
	content: string;
}
