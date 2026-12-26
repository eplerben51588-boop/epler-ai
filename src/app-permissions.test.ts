import { describe, expect, it } from "vitest";
import {
  checkActiveAppPermission, recheckAppPermission, registerPermissionTask,
  isPermissionTaskActive, isValidAppPermissionCategorySet
} from "./app-permissions";

function fakeDb(row: Record<string, unknown> | null, options: { throwOnFirst?: boolean; changes?: number; throwOnRun?: boolean } = {}): D1Database {
  return {
    prepare: () => ({
      bind: () => ({
        first: async () => {
          if (options.throwOnFirst) throw new Error("database unavailable");
          return row;
        },
        run: async () => {
          if (options.throwOnRun) throw new Error("database unavailable");
          return { success: true, meta: { changes: options.changes ?? 1 } };
        }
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
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, provider: "outlook" }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects revoked grants", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, status: "revoked" }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects expired grants and an expiry exactly equal to now", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, expires_at: "2028-01-01T00:00:00.000Z" }), scope, now)).resolves.toMatchObject({ allowed: false });
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, expires_at: now.toISOString() }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it.each(["not-a-date", "2030-99-99T00:00:00Z", "", null])("rejects malformed expiry %s", async expires_at => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, expires_at }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects malformed permission versions", async () => {
    for (const permission_version of [0, -1, 1.5, Number.NaN, "3"]) {
      await expect(checkActiveAppPermission(fakeDb({ ...activeRow, permission_version }), scope, now)).resolves.toMatchObject({ allowed: false });
    }
  });
  it("rejects invalid requested scopes", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow), { ...scope, ownerId: " " }, now)).resolves.toMatchObject({ allowed: false });
  });
  it("rejects malformed, non-string, and duplicate stored categories", async () => {
    for (const data_categories_json of ["{", '["inbox",4]', '["inbox","inbox"]']) {
      await expect(checkActiveAppPermission(fakeDb({ ...activeRow, data_categories_json }), scope, now)).resolves.toMatchObject({ allowed: false });
    }
  });
  it("fails closed when permission storage throws", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow, { throwOnFirst: true }), scope, now)).resolves.toMatchObject({ allowed: false });
  });
  it("allows only the exact active scope and returns its version", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow), scope, now)).resolves.toMatchObject({ allowed: true, permissionVersion: 3 });
  });
  it("rejects a task whose permission version became stale after revocation", async () => {
    await expect(recheckAppPermission(fakeDb({ ...activeRow, permission_version: 4 }), scope, 3)).resolves.toBe(false);
  });
  it("rejects invalid expected versions and storage errors during recheck", async () => {
    await expect(recheckAppPermission(fakeDb(activeRow), scope, 0)).resolves.toBe(false);
    await expect(recheckAppPermission(fakeDb(activeRow, { throwOnFirst: true }), scope, 3)).resolves.toBe(false);
  });
  it("accepts a fresh recheck only when the captured version still matches", async () => {
    await expect(recheckAppPermission(fakeDb(activeRow), scope, 3)).resolves.toBe(true);
  });
  it("registers tasks only for valid scopes and matching approved versions", async () => {
    await expect(registerPermissionTask(fakeDb(activeRow), "task-1", scope, 3, now)).resolves.toBe(true);
    await expect(registerPermissionTask(fakeDb(activeRow, { changes: 0 }), "task-2", scope, 3, now)).resolves.toBe(false);
    await expect(registerPermissionTask(fakeDb(activeRow), "task-3", scope, 0, now)).resolves.toBe(false);
    await expect(registerPermissionTask(fakeDb(activeRow), "task-4", { ...scope, accountId: "" }, 3, now)).resolves.toBe(false);
    await expect(registerPermissionTask(fakeDb(activeRow, { throwOnRun: true }), "task-5", scope, 3, now)).resolves.toBe(false);
  });
  it("checks task ownership, current permission version, status, and finite expiry", async () => {
    const activeTask = {
      task_status: "running", permission_version: 3, permission_status: "approved",
      current_version: 3, expires_at: activeRow.expires_at
    };
    await expect(isPermissionTaskActive(fakeDb(activeTask), "task-1", "owner-1", 3, now)).resolves.toBe(true);
    await expect(isPermissionTaskActive(fakeDb({ ...activeTask, expires_at: "bad-date" }), "task-1", "owner-1", 3, now)).resolves.toBe(false);
    await expect(isPermissionTaskActive(fakeDb({ ...activeTask, current_version: 4 }), "task-1", "owner-1", 3, now)).resolves.toBe(false);
    await expect(isPermissionTaskActive(fakeDb(activeTask, { throwOnFirst: true }), "task-1", "owner-1", 3, now)).resolves.toBe(false);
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
  it("rejects duplicate, empty, and malformed categories", () => {
    expect(isValidAppPermissionCategorySet("maya", ["balances", "balances"])).toBe(false);
    expect(isValidAppPermissionCategorySet("maya", [])).toBe(false);
    expect(isValidAppPermissionCategorySet("maya", [" "])).toBe(false);
    expect(isValidAppPermissionCategorySet("maya", null as unknown as string[])).toBe(false);
  });
});
