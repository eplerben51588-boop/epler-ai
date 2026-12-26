/**
 * Free-plan-only EPLER image generation.
 * The model is fixed to Cloudflare Workers AI FLUX.1 schnell. Paid third-party
 * providers are deliberately not used. Dispatch is disabled unless the owner
 * has explicitly confirmed the Workers Free plan and enabled this capability.
 */
import type { Env } from "./types";

export const FREE_IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";
export const FREE_IMAGE_EDIT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
export const DAILY_IMAGE_LIMIT = 2;
export interface ImageGenerationInput { prompt: string; }
export interface ImageGenerationResult { image: string; mimeType: "image/jpeg"; model: string; remainingToday: number; }

export interface ImageEditInput { prompt: string; imageBytes: Uint8Array; }

function jpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  const frameMarkers = new Set([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf]);
  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset++; continue; }
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;
    if (frameMarkers.has(marker)) {
      if (segmentLength < 7) return null;
      const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
      const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segmentLength;
  }
  return null;
}

export function validateImageEditInput(value: unknown): ImageEditInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const prompt = validateImagePrompt(body.prompt);
  if (!prompt || typeof body.imageBase64 !== "string" || body.imageBase64.length < 8 ||
      body.imageBase64.length > 700_000 || body.imageBase64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(body.imageBase64)) return null;
  try {
    const binary = atob(body.imageBase64);
    if (binary.length > 512_000) return null;
    const imageBytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    const dimensions = jpegDimensions(imageBytes);
    if (!dimensions || dimensions.width >= 512 || dimensions.height >= 512) return null;
    return { prompt, imageBytes };
  } catch { return null; }
}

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

export async function editFreeImage(
  env: Env, ownerId: string, input: unknown
): Promise<{ ok: true; result: { image: string; mimeType: "image/png"; model: string; remainingToday: number } } | { ok: false; status: number; error: string }> {
  const parsed = validateImageEditInput(input);
  if (!parsed) return { ok: false, status: 400, error: "Choose a JPEG smaller than 512 × 512 pixels and enter an edit prompt up to 1,200 characters." };
  if (env.MEDIA_FREE_PLAN_CONFIRMED !== "true" || env.MEDIA_GENERATION_ENABLED !== "true") {
    return { ok: false, status: 503, error: "AI image editing is disabled until the owner confirms the Cloudflare Workers Free plan and enables the free-only media feature." };
  }
  if (!env.MEDIA_DB) return { ok: false, status: 503, error: "Daily free-generation quota storage is unavailable. Editing remains disabled." };
  const day = new Date().toISOString().slice(0, 10);
  let quota: { image_generations: number } | null;
  try {
    quota = await env.MEDIA_DB.prepare(
      "INSERT INTO media_usage_daily (owner_id, usage_date, image_generations) VALUES (?, ?, 1) " +
      "ON CONFLICT(owner_id, usage_date) DO UPDATE SET image_generations = image_generations + 1 " +
      "WHERE image_generations < ? RETURNING image_generations"
    ).bind(ownerId, day, DAILY_IMAGE_LIMIT).first<{ image_generations: number }>();
  } catch {
    return { ok: false, status: 503, error: "Daily quota storage is not ready. No image was edited." };
  }
  if (!quota) return { ok: false, status: 429, error: "Daily free image quota reached. Generation and editing share the same two-call daily limit." };
  const releaseQuota = async () => {
    await env.MEDIA_DB!.prepare(
      "UPDATE media_usage_daily SET image_generations = CASE WHEN image_generations > 0 THEN image_generations - 1 ELSE 0 END WHERE owner_id = ? AND usage_date = ?"
    ).bind(ownerId, day).run().catch(() => undefined);
  };
  try {
    const form = new FormData();
    form.append("prompt", parsed.prompt);
    form.append("input_image_0", new Blob([parsed.imageBytes.slice().buffer], { type: "image/jpeg" }), "reference.jpg");
    form.append("width", "1024");
    form.append("height", "1024");
    const serialized = new Response(form);
    const contentType = serialized.headers.get("content-type");
    if (!serialized.body || !contentType) throw new Error("Could not serialize image-edit request.");
    const ai = env.AI as unknown as { run: (model: string, input: unknown) => Promise<unknown> };
    const output = await ai.run(FREE_IMAGE_EDIT_MODEL, {
      multipart: { body: serialized.body, contentType }
    }) as { image?: unknown };
    if (typeof output?.image !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(output.image) || output.image.length > 12_000_000) {
      await releaseQuota();
      return { ok: false, status: 502, error: "The image-edit model returned an invalid or oversized image. No file was saved." };
    }
    return { ok: true, result: {
      image: output.image, mimeType: "image/png", model: FREE_IMAGE_EDIT_MODEL,
      remainingToday: Math.max(0, DAILY_IMAGE_LIMIT - quota.image_generations)
    } };
  } catch (error) {
    await releaseQuota();
    console.error("EPLER AI free image editing failed:", error);
    return { ok: false, status: 502, error: "Free image editing is unavailable or the free allocation is exhausted. No paid fallback was attempted." };
  }
}
