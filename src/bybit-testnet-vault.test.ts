import { describe, expect, it } from "vitest";

describe("Bybit testnet vault isolation contract", () => {
  it("uses only the dedicated testnet origin and does not expose an order route", async () => {
    const vault = (await import("./bybit-testnet-vault")).handleBybitTestnetVault.toString();
    expect(vault).toContain("api-testnet.bybit.com");
    expect(vault).not.toContain("api.bybit.com/");
    expect(vault).not.toContain("order/create");
  });
  it("keeps testnet credentials owner-scoped and encrypted", async () => {
    const vault = (await import("./bybit-testnet-vault")).handleBybitTestnetVault.toString();
    expect(vault).toContain("encrypted_credentials");
    expect(vault).toContain("owner_id");
    expect(vault).toContain("status='confirmed'");
    expect(vault).toContain("encrypted_credentials=''");
  });
});
