/**
 * EPLER AI — Cloudflare Worker API
 *
 * Secure, same-origin chat endpoint with streamed Workers AI responses.
 * Production deployment is intentionally not part of this change.
 */
import { Env, ChatMessage } from "./types";
import { getMediaReadiness } from "./media";

const MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";
const MAX_BODY_BYTES = 64 * 1024;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 12_000;
const SYSTEM_PROMPT = [
  "You are EPLER AI, a capable, honest, and practical personal AI assistant.",
  "Be clear, accurate, and useful. Ask a focused question when essential information is missing.",
  "Never claim to have accessed an account, changed a file, run a test, deployed software, or completed an action unless a connected tool confirms it.",
  "Distinguish verified facts from assumptions, estimates, opinions, and predictions.",
  "Protect the user's privacy. Never request passwords, API keys, access tokens, or recovery codes in chat.",
  "Ask for explicit approval before consequential actions such as publishing, deploying, spending money, sending messages, deleting data, or changing security permissions.",
  "When a task is too large, break it into clear stages and report what is and is not complete."
].join(" ");

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return json({ error: "Method not allowed" }, 405);
      }
      return json({ ok: true, service: "EPLER AI API", model: MODEL_ID });
    }

    if (url.pathname === "/api/media/capabilities") {\n      if (request.method !== "GET") {\n        return json({ error: "Method not allowed" }, 405);\n      }\n      return json(getMediaReadiness());\n    }\n\n    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return json({ error: "Method not allowed" }, 405);
      }
      return handleChatRequest(request, env);
    }

    // Static frontend assets are served by the Workers Assets binding.
    return env.ASSETS.fetch(request);
  }
} satisfies ExportedHandler<Env>;

async function handleChatRequest(request: Request, env: Env): Promise<Response> {
  try {
    const declaredLength = Number(request.headers.get("content-length") || "0");
    if (declaredLength > MAX_BODY_BYTES) {
      return json({ error: "Request is too large." }, 413);
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return json({ error: "Request is too large." }, 413);
    }

    let payload: unknown;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return json({ error: "Request body must be valid JSON." }, 400);
    }

    if (!payload || typeof payload !== "object" || !("messages" in payload)) {
      return json({ error: "A messages array is required." }, 400);
    }

    const rawMessages = (payload as { messages?: unknown }).messages;
    if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
      return json({ error: "Send at least one message." }, 400);
    }
    if (rawMessages.length > MAX_MESSAGES) {
      return json({ error: `A maximum of ${MAX_MESSAGES} messages is allowed.` }, 400);
    }

    // Only accept user/assistant turns. The server always owns the system prompt.
    const messages: ChatMessage[] = [];
    for (const item of rawMessages) {
      if (!item || typeof item !== "object") {
        return json({ error: "Each message must be an object." }, 400);
      }
      const candidate = item as { role?: unknown; content?: unknown };
      if (candidate.role !== "user" && candidate.role !== "assistant") {
        return json({ error: "Message roles must be user or assistant." }, 400);
      }
      if (typeof candidate.content !== "string") {
        return json({ error: "Message content must be text." }, 400);
      }
      const content = candidate.content.trim();
      if (!content || content.length > MAX_MESSAGE_CHARS) {
        return json({ error: `Each message must contain 1 to ${MAX_MESSAGE_CHARS} characters.` }, 400);
      }
      messages.push({ role: candidate.role, content });
    }

    if (!messages.some((message) => message.role === "user")) {
      return json({ error: "At least one user message is required." }, 400);
    }

    const stream = await env.AI.run(
      MODEL_ID,
      {
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 1536,
        stream: true
      }
    );

    return new Response(stream, {
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-store, no-transform",
        "connection": "keep-alive",
        "x-content-type-options": "nosniff"
      }
    });
  } catch (error) {
    console.error("EPLER AI chat request failed:", error);
    return json({ error: "EPLER AI could not complete that request. Please try again." }, 502);
  }
}
