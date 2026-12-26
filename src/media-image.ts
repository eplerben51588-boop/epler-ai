export const FREE_IMAGE_MODEL_ID = "@cf/black-forest-labs/flux-1-schnell";
export const MAX_IMAGE_PROMPT_CHARS = 2048;

export function validateImagePrompt(value: unknown): { ok: true; prompt: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: "A text prompt is required." };
  const prompt = value.trim();
  if (!prompt) return { ok: false, error: "Enter a description of the image you want to create." };
  if (prompt.length > MAX_IMAGE_PROMPT_CHARS) return { ok: false, error: "Image prompts must be 2,048 characters or fewer." };
  return { ok: true, prompt };
}
