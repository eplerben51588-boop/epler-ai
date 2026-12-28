import { describe, expect, it } from "vitest";
import {
  checkActiveAppPermission, recheckAppPermission, registerPermissionTask,
  isPermissionTaskActive, isValidAppPermissionCategorySet, transitionAppPermission, expireAppPermission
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

describe("permission category allowlist hardening (30 cases)", () => {
  it.each([
    ["empty provider", "", ["profile"], false],
    ["unknown provider", "unknown-service", ["profile"], false],
    ["unknown category", "gmail", ["debug_dump"], false],
    ["whitespace category", "gmail", [" inbox"], false],
    ["duplicate category", "gmail", ["inbox", "inbox"], false],
    ["empty categories", "gmail", [], false],
    ["email profile", "gmail", ["profile"], true],
    ["email inbox", "gmail", ["inbox"], true],
    ["email messages", "outlook", ["messages"], true],
    ["email contacts", "gmail", ["contacts"], true],
    ["email files", "outlook", ["files"], true],
    ["social media read", "instagram", ["media"], true],
    ["social analytics read", "facebook", ["analytics"], true],
    ["messaging read", "messenger", ["messages"], true],
    ["unsupported send action", "messenger", ["send"], false],
    ["unsupported publish action", "instagram", ["publish"], false],
    ["unsupported trade action", "binance", ["trade"], false],
    ["unsupported withdrawal action", "coinsph", ["withdrawals"], false],
    ["unsupported transfer action", "gcash", ["transfers"], false],
    ["financial balances on email", "gmail", ["balances"], false],
    ["financial transactions on social", "facebook", ["transactions"], false],
    ["financial positions on email", "outlook", ["positions"], false],
    ["financial order history on social", "tiktok", ["order_history"], false],
    ["financial market data on email", "gmail", ["market_data"], false],
    ["Coins.ph balances", "coinsph", ["balances"], true],
    ["Binance transactions", "binance", ["transactions"], true],
    ["Bybit positions", "bybit", ["positions"], true],
    ["Kraken order history", "kraken", ["order_history"], true],
    ["eToro market data", "etoro", ["market_data"], true],
    ["financial profile plus balance", "maya", ["profile", "balances"], true]
  ] as const)("validates %s", (_label, provider, categories, expected) => {
    expect(isValidAppPermissionCategorySet(provider, [...categories])).toBe(expected);
  });


  it("does not register a task for a category outside the active grant", async () => {
    const narrower = { ...activeRow, data_categories_json: '["profile"]' };
    await expect(registerPermissionTask(fakeDb(narrower), "task-out-of-scope", scope, 3, now)).resolves.toBe(false);
  });
  it("rejects non-canonical expiry timestamps", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, expires_at: "2030-01-01" }), scope, now))
      .resolves.toMatchObject({ allowed: false });
  });
  it("rejects control characters and padded scope identifiers", async () => {
    await expect(checkActiveAppPermission(fakeDb(activeRow), { ...scope, accountId: " account@example.test" }, now))
      .resolves.toMatchObject({ allowed: false });
    await expect(checkActiveAppPermission(fakeDb(activeRow), { ...scope, dataCategory: "inbox\\n" }, now))
      .resolves.toMatchObject({ allowed: false });
  });
  it("rejects oversized stored category JSON", async () => {
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, data_categories_json: "x".repeat(2049) }), scope, now))
      .resolves.toMatchObject({ allowed: false });
  });
  it("rejects more than twelve stored categories", async () => {
    const many = JSON.stringify(["profile","inbox","messages","media","analytics","contacts","files","balances","transactions","positions","order_history","market_data","extra"]);
    await expect(checkActiveAppPermission(fakeDb({ ...activeRow, data_categories_json: many }), scope, now))
      .resolves.toMatchObject({ allowed: false });
  });

  it("rejects a stored permission row containing an unsupported action category", async () => {
    const polluted = { ...activeRow, data_categories_json: '["inbox","send"]' };
    await expect(checkActiveAppPermission(fakeDb(polluted), scope, now))
      .resolves.toMatchObject({ allowed: false });
  });

  it("rejects a stored permission row for an unknown provider", async () => {
    const polluted = { ...activeRow, provider: "unknown-service", data_categories_json: '["inbox"]' };
    await expect(checkActiveAppPermission(fakeDb(polluted), { ...scope, provider: "unknown-service" }, now))
      .resolves.toMatchObject({ allowed: false });
  });
});


describe("atomic app-permission state transitions", () => {
  function transitionDb(firstChanges: number) {
    const batches: Array<Array<{ sql: string; values: unknown[] }>> = [];
    const db = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) { return { sql, values }; }
        };
      },
      async batch(statements: Array<{ sql: string; values: unknown[] }>) {
        batches.push(statements);
        return statements.map((_, index) => ({
          success: true,
          meta: { changes: index === 0 ? firstChanges : 0 }
        }));
      }
    } as unknown as D1Database;
    return { db, batches };
  }

  it("writes approval state and audit record in one guarded batch", async () => {
    const { db, batches } = transitionDb(1);
    await expect(transitionAppPermission(
      db, "permission-1", "owner-1", "approved",
      "2029-01-01T00:00:00.000Z", "2029-01-02T00:00:00.000Z"
    )).resolves.toBe(true);
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(2);
    expect(batches[0][0].sql).toContain("status = 'pending'");
    expect(batches[0][1].sql).toContain("WHERE changes() = 1");
  });

  it("does not record an audit event when a concurrent transition wins", async () => {
    const { db, batches } = transitionDb(0);
    await expect(transitionAppPermission(
      db, "permission-1", "owner-1", "denied", "2029-01-01T00:00:00.000Z"
    )).resolves.toBe(false);
    expect(batches[0][1].sql).toContain("WHERE changes() = 1");
  });

  it("cancels running tasks only after a successful revoke and audit insert", async () => {
    const { db, batches } = transitionDb(1);
    await expect(transitionAppPermission(
      db, "permission-1", "owner-1", "revoked", "2029-01-01T00:00:00.000Z"
    )).resolves.toBe(true);
    expect(batches[0]).toHaveLength(3);
    expect(batches[0][1].sql).toContain("WHERE changes() = 1");
    expect(batches[0][2].sql).toContain("AND changes() = 1");
    const conflict = transitionDb(0);
    await expect(transitionAppPermission(
      conflict.db, "permission-1", "owner-1", "revoked", "2029-01-01T00:00:00.000Z"
    )).resolves.toBe(false);
  });

  it("rejects invalid identifiers and non-canonical or expired timestamps", async () => {
    const { db, batches } = transitionDb(1);
    await expect(transitionAppPermission(db, " ", "owner-1", "denied", "2029-01-01T00:00:00.000Z")).resolves.toBe(false);
    await expect(transitionAppPermission(db, "permission-1", "owner-1", "approved", "bad-date", "2030-01-01T00:00:00.000Z")).resolves.toBe(false);
    await expect(transitionAppPermission(db, "permission-1", "owner-1", "approved", "2029-01-01T00:00:00.000Z", "2028-01-01T00:00:00.000Z")).resolves.toBe(false);
    expect(batches).toHaveLength(0);
  });
});


describe("idempotent app-permission expiry", () => {
  function expiryDb(changes: number) {
    const batches: Array<Array<{ sql: string; values: unknown[] }>> = [];
    const db = {
      prepare(sql: string) {
        return { bind(...values: unknown[]) { return { sql, values }; } };
      },
      async batch(statements: Array<{ sql: string; values: unknown[] }>) {
        batches.push(statements);
        return statements.map((_, index) => ({
          success: true, meta: { changes: index === 0 ? changes : 0 }
        }));
      }
    } as unknown as D1Database;
    return { db, batches };
  }

  it("records expiry and cancels tasks only when the approved grant changes", async () => {
    const { db, batches } = expiryDb(1);
    await expect(expireAppPermission(db, "permission-1", "owner-1", "2026-12-28T12:00:00.000Z")).resolves.toBe(true);
    expect(batches[0]).toHaveLength(3);
    expect(batches[0][0].sql).toContain("status = 'approved'");
    expect(batches[0][1].sql).toContain("WHERE changes() = 1");
    expect(batches[0][2].sql).toContain("AND changes() = 1");
  });

  it("does not duplicate audit or task updates when another request already expired the grant", async () => {
    const { db, batches } = expiryDb(0);
    await expect(expireAppPermission(db, "permission-1", "owner-1", "2026-12-28T12:00:00.000Z")).resolves.toBe(false);
    expect(batches[0][1].sql).toContain("WHERE changes() = 1");
    expect(batches[0][2].sql).toContain("AND changes() = 1");
  });

  it("rejects invalid expiry inputs before a database batch", async () => {
    const { db, batches } = expiryDb(1);
    await expect(expireAppPermission(db, " ", "owner-1", "bad-date")).resolves.toBe(false);
    expect(batches).toHaveLength(0);
  });
});
