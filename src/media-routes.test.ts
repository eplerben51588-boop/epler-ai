import { describe, expect, it, vi } from "vitest";
import worker from "./index";
import type { Env } from "./types";

describe("private image-generation routes", () => {
  it.each([
    ["/api/media/generate-image", JSON.stringify({ prompt: "A studio product photo" })],
    ["/api/media/edit-image", JSON.stringify({ prompt: "Restyle the background", imageBase64: "aW1hZ2U=" })]
  ])("requires an authenticated owner before processing %s", async (path, body) => {
    const prepare = vi.fn();
    const run = vi.fn();
    const env = {
      MEDIA_DB: { prepare },
      AI: { run },
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const response = await worker.fetch(new Request("https://epler.test" + path, {
      method: "POST",
      headers: {
        origin: "https://epler.test",
        "content-type": "application/json"
      },
      body
    }), env);

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "Sign in to EPLER AI first." });
    expect(prepare).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    "/api/media/generate-image",
    "/api/media/edit-image"
  ])("rejects cross-origin POST requests to %s before touching private services", async path => {
    const prepare = vi.fn();
    const run = vi.fn();
    const env = { MEDIA_DB: { prepare }, AI: { run } } as unknown as Env;

    const response = await worker.fetch(new Request("https://epler.test" + path, {
      method: "POST",
      headers: {
        origin: "https://attacker.example",
        "content-type": "application/json"
      },
      body: "{}"
    }), env);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "A same-origin request is required." });
    expect(prepare).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it.each([
    "/api/media/generate-image",
    "/api/media/edit-image"
  ])("rejects non-POST requests to %s before touching private services", async path => {
    const prepare = vi.fn();
    const run = vi.fn();
    const env = { MEDIA_DB: { prepare }, AI: { run } } as unknown as Env;

    const response = await worker.fetch(new Request("https://epler.test" + path, {
      method: "GET"
    }), env);

    expect(response.status).toBe(405);
    expect(prepare).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
  
  it.each([
    ["/api/media/generate-image", "{invalid json"],
    ["/api/media/edit-image", "{invalid json"]
  ])("authenticates before parsing a malformed body on %s", async (path, body) => {
    const prepare = vi.fn();
    const run = vi.fn();
    const env = {
      MEDIA_DB: { prepare },
      AI: { run },
      MEDIA_FREE_PLAN_CONFIRMED: "true",
      MEDIA_GENERATION_ENABLED: "true"
    } as unknown as Env;

    const response = await worker.fetch(new Request("https://epler.test" + path, {
      method: "POST",
      headers: {
        origin: "https://epler.test",
        "content-type": "application/json"
      },
      body
    }), env);

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: "Sign in to EPLER AI first." });
    expect(prepare).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });


  it.each([
    "/api/media/generate-image",
    "/api/media/edit-image"
  ])("rejects POST requests without an Origin header on %s", async path => {
    const prepare = vi.fn();
    const run = vi.fn();
    const env = { MEDIA_DB: { prepare }, AI: { run } } as unknown as Env;

    const response = await worker.fetch(new Request("https://epler.test" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    }), env);

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "A same-origin request is required." });
    expect(prepare).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

});
