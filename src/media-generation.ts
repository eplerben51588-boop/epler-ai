/**
 * Free-plan-only EPLER image generation.
 * The model is fixed to Cloudflare Workers AI FLUX.1 schnell. Paid third-party
 * providers are deliberately not used. Dispatch is disabled unless the owner
 * has explicitly confirmed the Workers Free plan and enabled this capability.
 */
import type { Env } from "./types";

export const FREE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const DAILY_IMAGE_LIMIT = 2;
export interface ImageGenerationInput { prompt: string; }
export interface ImageGenerationResult { image: string; mimeType: "image/jpeg"; model: string; remainingToday: number; }

export function validateImagePrompt(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const prompt = value.trim();
  if (!prompt || prompt.length > 1200 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(prompt)) return null;
  return prompt;
}

export async function generateFreeImage(
  env: Env, ownerId: string, input: unknown
): Promise<{ ok: true; result: ImageGenerationResult } | { ok: false; status: number; error: string }> {
  const body = input && typeof input === "object" && !Array.isArray(input)
    ? input as Record<string, unknown> : {};
  const prompt = validateImagePrompt(body.prompt);
  if (!prompt) return { ok: false, status: 400, error: "Enter an image prompt from 1 to 1,200 characters." };
  if (env.MEDIA_FREE_PLAN_CONFIRMED !== "true" || env.MEDIA_GENERATION_ENABLED !== "true") {
    return { ok: false, status: 503, error: "Image generation is disabled until the owner confirms the Cloudflare Workers Free plan and enables the free-only media feature." };
  }
  if (!env.MEDIA_DB) return { ok: false, status: 503, error: "Daily free-generation quota storage is unavailable. Generation remains disabled." };

  const day = new Date().toISOString().slice(0, 10);
  let quota: { image_generations: number } | null;
  try {
    quota = await env.MEDIA_DB.prepare(
      "INSERT INTO media_usage_daily (owner_id, usage_date, image_generations) VALUES (?, ?, 1) " +
      "ON CONFLICT(owner_id, usage_date) DO UPDATE SET image_generations = image_generations + 1 " +
      "WHERE image_generations < ? RETURNING image_generations"
    ).bind(ownerId, day, DAILY_IMAGE_LIMIT).first<{ image_generations: number }>();
  } catch {
    return { ok: false, status: 503, error: "Daily quota storage is not ready. No image was generated." };
  }
  if (!quota) return { ok: false, status: 429, error: "Daily free image limit reached. Try again after the UTC daily reset." };

  const releaseQuota = async () => {
    await env.MEDIA_DB!.prepare(
      "UPDATE media_usage_daily SET image_generations = CASE WHEN image_generations > 0 THEN image_generations - 1 ELSE 0 END WHERE owner_id = ? AND usage_date = ?"
    ).bind(ownerId, day).run().catch(() => undefined);
  };

  try {
    const output = await env.AI.run(FREE_IMAGE_MODEL, {
      prompt,
      steps: 4
    }) as { image?: unknown };
    if (typeof output?.image !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(output.image) || output.image.length > 12_000_000) {
      await releaseQuota();
      return { ok: false, status: 502, error: "The image model returned an invalid or oversized image. No file was saved." };
    }
    return { ok: true, result: {
      image: output.image,
      mimeType: "image/jpeg",
      model: FREE_IMAGE_MODEL,
      remainingToday: Math.max(0, DAILY_IMAGE_LIMIT - quota.image_generations)
    } };
  } catch (error) {
    await releaseQuota();
    console.error("EPLER AI free image generation failed:", error);
    return { ok: false, status: 502, error: "Free image generation is temporarily unavailable or the free allocation is exhausted. No paid fallback was attempted." };
  }
}
