import { describe, expect, it } from "vitest";

describe("Bybit testnet vault isolation contract", () => {
  it("uses only the dedicated testnet origin and does not expose an order route", async () => {
    const mod = await import("./bybit-testnet-vault");
    expect(mod.BYBIT_TESTNET_API_ORIGIN).toBe("https://api-testnet.bybit.com");
    expect(mod.BYBIT_TESTNET_API_ORIGIN).not.toContain("api.bybit.com/");
    expect(mod.handleBybitTestnetVault.toString()).not.toContain("order/create");
  });
  it("keeps testnet credentials owner-scoped and encrypted", async () => {
    const vault = (await import("./bybit-testnet-vault")).handleBybitTestnetVault.toString();
    expect(vault).toContain("encrypted_credentials");
    expect(vault).toContain("owner_id");
    expect(vault).toContain("status='confirmed'");
    expect(vault).toContain("encrypted_credentials=''");
  });
});
