import { Env, ChatMessage } from "./types";

const MODEL_ID = "@cf/google/gemma-4-26b-a4b-it";
const SYSTEM_PROMPT =
  "You are EPLER AI, a helpful, honest, and practical personal AI assistant. Be clear, accurate, and concise. Distinguish facts from uncertainty and never claim to have taken an action you did not take.";

const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 12000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { Allow: "GET", "Cache-Control": "no-store" },
        });
      }
      return Response.json(
        { ok: true, service: "EPLER AI", model: MODEL_ID },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    if (url.pathname === "/api/chat") {
      if (request.method !== "POST") {
        return new Response("Method not allowed", {
          status: 405,
          headers: { Allow: "POST", "Cache-Control": "no-store" },
        });
      }
      return handleChatRequest(request, env);
    }

    if (url.pathname.startsWith("/api/")) {
      return new Response("Not found", { status: 404 });
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

async function handleChatRequest(request: Request, env: Env): Promise<Response> {
  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return Response.json({ error: "Content-Type must be application/json" }, {
        status: 415,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const declaredLength = Number(request.headers.get("content-length") || 0);
    if (declaredLength > 256_000) {
      return Response.json({ error: "Request is too large" }, {
        status: 413,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const body = (await request.json()) as { messages?: unknown };
    if (!body || !Array.isArray(body.messages)) {
      return Response.json({ error: "A messages array is required" }, {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    if (body.messages.length === 0 || body.messages.length > MAX_MESSAGES) {
      return Response.json({ error: `Send between 1 and ${MAX_MESSAGES} messages` }, {
        status: 400,
        headers: { "Cache-Control": "no-store" },
      });
    }

    const messages: ChatMessage[] = [];
    for (const item of body.messages) {
      if (!item || typeof item !== "object") {
        return Response.json({ error: "Each message must be an object" }, {
          status: 400,
          headers: { "Cache-Control": "no-store" },
        });
      }
      const candidate = item as { role?: unknown; content?: unknown };
      if (
        (candidate.role !== "user" && candidate.role !== "assistant") ||
        typeof candidate.content !== "string" ||
        candidate.content.trim().length === 0 ||
        candidate.content.length > MAX_MESSAGE_CHARS
      ) {
        return Response.json({ error: "Message role or content is invalid" }, {
          status: 400,
          headers: { "Cache-Control": "no-store" },
        });
      }
      messages.push({ role: candidate.role, content: candidate.content });
    }

    const stream = await env.AI.run(
      MODEL_ID,
      {
        messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
        max_tokens: 1024,
        stream: true,
      },
    );

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("EPLER AI chat request failed:", error);
    return Response.json(
      { error: "EPLER AI could not process this request. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
