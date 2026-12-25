import { describe, expect, it } from "vitest";
import { checkActiveAppPermission, recheckAppPermission, isValidAppPermissionCategorySet } from "./app-permissions";

function fakeDb(row: Record<string, unknown> | null): D1Database {
  return {
    prepare: () => ({
      bind: () => ({
        first: async () => row
      })
    })
  } as unknown as D1Database;
}
const scope = {
  permissionId: "permission-1", ownerId: "owner-1", provider: "gmail",
  accountId: "account@example.test", dataCategory: "inbox"
};
const activeRow = {
  provider: "gmail", account_id: "account@example.test",
  data_categories_json: '["inbox","profile"]', status: "approved",
  permission_version: 3, expires_at: "2030-01-01T00:00:00.000Z"
};
const now = new Date("2029-01-01T00:00:00.000Z");

describe("scoped app permission checks", () => {
  it("fails closed without permission storage", async () => {
    await expect(checkActiveAppPermission(undefined, scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects unknown grants", async () => {
    await expect(checkActiveAppPermission(fakeDb(null), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects a different account or provider", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, account_id: "other@example.test" }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects revoked grants", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, status: "revoked" }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects expired grants", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, expires_at: "2028-01-01T00:00:00.000Z" }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects categories outside the approved scope", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow), { ...scope, dataCategory: "contacts" }, now)).resolves.toMatchObject({ allowed: false });
  });
  it("allows only the exact active scope and returns its version", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow), scope, now)).resolves.toMatchObject({ allowed: true, permissionVersion: 3 });
  });
  it("rejects a task whose permission version became stale after revocation", async () => {
    await expect(recheckAppPermission(fakeDb({ ...activeRow, permission_version: 4 }), scope, 3)).resolves.toBe(false);
  });
  it("accepts a fresh recheck only when the captured version still matches", async () => {
    await expect(recheckAppPermission(fakeDb(activeRow), scope, 3)).resolves.toBe(true);
  });
});


describe("financial permission category separation", () => {
  it("allows read-only balance and transaction scopes for Coins.ph", () => {
    expect(isValidAppPermissionCategorySet("coinsph", ["balances", "transactions"])).toBe(true);
  });
  it("allows holdings and past-order history for an exchange", () => {
    expect(isValidAppPermissionCategorySet("binance", ["positions", "order_history", "market_data"])).toBe(true);
  });
  it("rejects financial scopes for a non-financial provider", () => {
    expect(isValidAppPermissionCategorySet("gmail", ["balances"])).toBe(false);
  });
  it("rejects messaging scopes for a financial provider", () => {
    expect(isValidAppPermissionCategorySet("gcash", ["inbox", "balances"])).toBe(false);
  });
  it("allows normal messaging read scopes for Gmail", () => {
    expect(isValidAppPermissionCategorySet("gmail", ["inbox", "profile"])).toBe(true);
  });
  it("rejects duplicate categories", () => {
    expect(isValidAppPermissionCategorySet("maya", ["balances", "balances"])).toBe(false);
  });
});
