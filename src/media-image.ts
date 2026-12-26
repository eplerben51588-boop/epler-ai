export const FREE_IMAGE_MODEL_ID = "@cf/black-forest-labs/flux-1-schnell";
export const MAX_IMAGE_PROMPT_CHARS = 2048;
export const DAILY_IMAGE_GENERATION_LIMIT = 5;

export function validateImagePrompt(value: unknown): { ok: true; prompt: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "A text prompt is required." };
  const prompt = value.trim();
  if (!prompt) return { ok: false, error: "Enter a description of the image you want to create." };
  if (prompt.length > MAX_IMAGE_PROMPT_CHARS) return { ok: false, error: "Image prompts must be 2,048 characters or fewer." };
  return { ok: true, prompt };
}

export function utcQuotaDate(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Counts attempts, not just successful renders, so repeated failures cannot bypass the free-use cap. */
export async function reserveDailyImageGeneration(
  db: D1Database,
  ownerId: string,
  now = new Date()
): Promise<{ allowed: boolean; used: number; limit: number }> {
  const date = utcQuotaDate(now);
  const result = await db.prepare(
    `INSERT INTO media_image_generation_usage (owner_id, usage_date, request_count)
     VALUES (?, ?, 1)
     ON CONFLICT(owner_id, usage_date) DO UPDATE
       SET request_count = request_count + 1
       WHERE request_count < ?
     RETURNING request_count`
  ).bind(ownerId, date, DAILY_IMAGE_GENERATION_LIMIT).all<{ request_count: number }>();
  const row = result.results?.[0];
  return row
    ? { allowed: true, used: Number(row.request_count), limit: DAILY_IMAGE_GENERATION_LIMIT }
    : { allowed: false, used: DAILY_IMAGE_GENERATION_LIMIT, limit: DAILY_IMAGE_GENERATION_LIMIT };
}
