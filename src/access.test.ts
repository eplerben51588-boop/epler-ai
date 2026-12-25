import { describe, expect, it } from "vitest";
import { verifyAccessIdentity } from "./access";

describe("Cloudflare Access identity verification", () => {
  it("fails closed when Access configuration is missing", async () => {
    const request = new Request("https://example.test/api/media/assets");
    await expect(verifyAccessIdentity(request)).resolves.toBeNull();
  });

  it("fails closed when the Access assertion is missing", async () => {
    const request = new Request("https://example.test/api/media/assets");
    await expect(verifyAccessIdentity(
      request,
      "https://example.cloudflareaccess.com",
      "expected-audience"
    )).resolves.toBeNull();
  });
});
