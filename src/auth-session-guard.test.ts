import { describe, expect, it } from "vitest";
import { requireSessionOwner } from "./auth";
import type { Env } from "./types";

describe("EPLER session cookie input guard", () => {
  it("rejects an oversized session cookie before querying the database", async () => {
    const env = {
      MEDIA_DB: {
        prepare() {
          throw new Error("An oversized session token must be rejected before database access.");
        }
      }
    } as unknown as Env;
    const request = new Request("https://epler.example/api/private", {
      method: "POST",
      headers: {
        origin: "https://epler.example",
        cookie: "__Host-epler_session=" + "x".repeat(129)
      }
    });

    const result = await requireSessionOwner(request, env);
    expect(result).toBeInstanceOf(Response);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
      await expect(result.json()).resolves.toEqual({
        error: "Sign in to EPLER AI first."
      });
    }
  });

  it("rejects a missing session cookie before querying the database", async () => {
    const env = {
      MEDIA_DB: {
        prepare() {
          throw new Error("A missing session token must be rejected before database access.");
        }
      }
    } as unknown as Env;
    const request = new Request("https://epler.example/api/private", {
      method: "POST",
      headers: { origin: "https://epler.example" }
    });

    const result = await requireSessionOwner(request, env);
    expect(result).toBeInstanceOf(Response);
    if (result instanceof Response) {
      expect(result.status).toBe(401);
      await expect(result.json()).resolves.toEqual({
        error: "Sign in to EPLER AI first."
      });
    }
  });
});
