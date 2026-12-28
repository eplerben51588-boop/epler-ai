import { isConnectedProvider } from "./connected-providers";
/**
 * Fail-closed permission checks for future connected-app operations.
 * Every provider operation must call this immediately before reading or acting.
 */
export interface AppPermissionScope {
  permissionId: string;
  ownerId: string;
  provider: string;
  accountId: string;
  dataCategory: string;
}

export interface AppPermissionCheck {
  allowed: boolean;
  permissionVersion?: number;
  reason: string;
}

const nonEmpty = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 256;

function validScope(scope: AppPermissionScope): boolean {
  const values = scope && [scope.permissionId, scope.ownerId, scope.provider, scope.accountId, scope.dataCategory];
  return !!values && values.every(value =>
    nonEmpty(value) && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value));
}

function validVersion(version: unknown): version is number {
  return Number.isSafeInteger(version) && (version as number) > 0;
}

function validExpiry(value: string | null, now: Date): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const expires = Date.parse(value);
  if (!Number.isFinite(expires) || !Number.isFinite(now.getTime())) return false;
  try { if (new Date(expires).toISOString() !== value) return false; } catch { return false; }
  return expires > now.getTime();
}

export async function checkActiveAppPermission(
  db: D1Database | undefined,
  scope: AppPermissionScope,
  now = new Date()
): Promise<AppPermissionCheck> {
  if (!db) return { allowed: false, reason: "Permission storage is not configured." };
  if (!validScope(scope)) return { allowed: false, reason: "Permission scope is invalid." };
  let row: {
    provider: string; account_id: string; data_categories_json: string;
    status: string; permission_version: number; expires_at: string | null;
  } | null;
  try {
    row = await db.prepare(
      "SELECT provider, account_id, data_categories_json, status, permission_version, expires_at FROM app_permissions WHERE permission_id = ? AND owner_id = ? LIMIT 1"
    ).bind(scope.permissionId, scope.ownerId).first<{
      provider: string; account_id: string; data_categories_json: string;
      status: string; permission_version: number; expires_at: string | null;
    }>();
  } catch {
    return { allowed: false, reason: "Permission storage could not verify this grant." };
  }
  if (!row) return { allowed: false, reason: "Permission grant was not found." };
  if (row.provider !== scope.provider || row.account_id !== scope.accountId) {
    return { allowed: false, reason: "Permission does not match this service and account." };
  }
  if (row.status !== "approved") return { allowed: false, reason: "Permission is not active." };
  if (!validExpiry(row.expires_at, now)) return { allowed: false, reason: "Permission has expired or has an invalid expiry." };
  if (!validVersion(row.permission_version)) return { allowed: false, reason: "Permission version is invalid." };

  let categories: unknown;
  if (typeof row.data_categories_json !== "string" || row.data_categories_json.length > 2048) {
    return { allowed: false, reason: "Permission scope is invalid." };
  }
  try { categories = JSON.parse(row.data_categories_json); } catch {
    return { allowed: false, reason: "Permission scope is invalid." };
  }
  if (!Array.isArray(categories) || categories.length > 12 ||
      !isValidAppPermissionCategorySet(scope.provider, categories as string[]) ||
      !categories.includes(scope.dataCategory)) {
    return { allowed: false, reason: "This data category was not approved or the stored scope is invalid." };
  }
  return { allowed: true, permissionVersion: row.permission_version, reason: "Active scoped permission verified." };
}

/**
 * Call again immediately before a provider request. Compare the returned version
 * with the task's captured version to reject work made stale by a revoke/regrant.
 */
export async function recheckAppPermission(
  db: D1Database | undefined,
  scope: AppPermissionScope,
  expectedVersion: number
): Promise<boolean> {
  if (!validVersion(expectedVersion)) return false;
  try {
    const current = await checkActiveAppPermission(db, scope);
    return current.allowed && current.permissionVersion === expectedVersion;
  } catch {
    return false;
  }
}

/**
 * Register a task only if the same permission version is still approved.
 * Call recheckAppPermission again immediately before making the provider request.
 */
export async function registerPermissionTask(
  db: D1Database | undefined,
  taskId: string,
  scope: AppPermissionScope,
  permissionVersion: number,
  now = new Date()
): Promise<boolean> {
  if (!db || !validScope(scope) || !nonEmpty(taskId) || taskId !== taskId.trim() ||
      !validVersion(permissionVersion) || !Number.isFinite(now.getTime())) return false;
  const current = await checkActiveAppPermission(db, scope, now);
  if (!current.allowed || current.permissionVersion !== permissionVersion) return false;
  const timestamp = now.toISOString();
  try {
    const result = await db.prepare(
      "INSERT INTO app_permission_tasks (task_id, permission_id, owner_id, permission_version, status, started_at, updated_at) " +
      "SELECT ?, permission_id, owner_id, ?, 'running', ?, ? FROM app_permissions " +
      "WHERE permission_id = ? AND owner_id = ? AND provider = ? AND account_id = ? " +
      "AND status = 'approved' AND permission_version = ? AND expires_at > ?"
    ).bind(
      taskId, permissionVersion, timestamp, timestamp, scope.permissionId, scope.ownerId,
      scope.provider, scope.accountId, permissionVersion, timestamp
    ).run();
    return result.meta.changes === 1;
  } catch {
    return false;
  }
}

export async function isPermissionTaskActive(
  db: D1Database | undefined,
  taskId: string,
  ownerId: string,
  permissionVersion: number,
  now = new Date()
): Promise<boolean> {
  if (!db || !nonEmpty(taskId) || !nonEmpty(ownerId) || !validVersion(permissionVersion) ||
      !Number.isFinite(now.getTime())) return false;
  try {
    const task = await db.prepare(
      "SELECT t.status AS task_status, t.permission_version, p.status AS permission_status, p.permission_version AS current_version, p.expires_at FROM app_permission_tasks t JOIN app_permissions p ON p.permission_id = t.permission_id AND p.owner_id = t.owner_id WHERE t.task_id = ? AND t.owner_id = ? LIMIT 1"
    ).bind(taskId, ownerId).first<{
      task_status: string; permission_version: number; permission_status: string;
      current_version: number; expires_at: string | null;
    }>();
    return !!task && task.task_status === "running" && task.permission_status === "approved" &&
      task.permission_version === permissionVersion && task.current_version === permissionVersion &&
      validExpiry(task.expires_at, now);
  } catch {
    return false;
  }
}

const FINANCIAL_PERMISSION_PROVIDERS = new Set([
  "coinsph", "maya", "gcash", "binance", "bybit", "okx", "kraken",
  "coinbase", "interactive-brokers", "etoro"
]);
const FINANCIAL_READ_CATEGORIES = new Set([
  "balances", "transactions", "positions", "order_history", "market_data"
]);
const APP_READ_CATEGORIES = new Set([
  "profile", "inbox", "messages", "media", "analytics", "contacts", "files",
  ...FINANCIAL_READ_CATEGORIES
]);


/**
 * Validate a read-only scope at both request time and access time. This second
 * check matters because database rows can be stale, malformed, or written by
 * an older application version. Action scopes such as send/publish/trade are
 * deliberately absent: they need separate exact-action authorization.
 */
export function isValidAppPermissionCategorySet(provider: string, categories: string[]): boolean {
  if (typeof provider !== "string" || !isConnectedProvider(provider) ||
      !Array.isArray(categories) || !categories.length ||
      categories.some(category => typeof category !== "string" || !category.trim() ||
        category !== category.trim() || !APP_READ_CATEGORIES.has(category)) ||
      new Set(categories).size !== categories.length) return false;
  if (FINANCIAL_PERMISSION_PROVIDERS.has(provider)) {
    return categories.every(category => category === "profile" || FINANCIAL_READ_CATEGORIES.has(category));
  }
  return categories.every(category => !FINANCIAL_READ_CATEGORIES.has(category));
}


export type AppPermissionTransition = "approved" | "denied" | "revoked";

/**
 * Apply a permission state transition and its audit record atomically.
 * The audit INSERT is guarded by SQLite changes() so stale concurrent
 * requests cannot record an event when their conditional UPDATE changed zero rows.
 */
export async function transitionAppPermission(
  db: D1Database | undefined,
  permissionId: string,
  ownerId: string,
  transition: AppPermissionTransition,
  now: string,
  expiresAt?: string
): Promise<boolean> {
  if (!db || !nonEmpty(permissionId) || !nonEmpty(ownerId) ||
      !Number.isFinite(Date.parse(now)) || new Date(now).toISOString() !== now) return false;
  if (transition === "approved" &&
      (typeof expiresAt !== "string" || !Number.isFinite(Date.parse(expiresAt)) ||
       new Date(expiresAt).toISOString() !== expiresAt || expiresAt <= now)) return false;
  try {
    const audit = (event: AppPermissionTransition) => db.prepare(
      "INSERT INTO app_permission_audit (audit_id, permission_id, owner_id, event, occurred_at) " +
      "SELECT ?, ?, ?, ?, ? WHERE changes() = 1"
    ).bind(crypto.randomUUID(), permissionId, ownerId, event, now);
    let statements: D1PreparedStatement[];
    if (transition === "approved") {
      statements = [
        db.prepare(
          "UPDATE app_permissions SET status = 'approved', approved_at = ?, expires_at = ?, permission_version = permission_version + 1, updated_at = ? " +
          "WHERE permission_id = ? AND owner_id = ? AND status = 'pending'"
        ).bind(now, expiresAt, now, permissionId, ownerId),
        audit("approved")
      ];
    } else if (transition === "denied") {
      statements = [
        db.prepare(
          "UPDATE app_permissions SET status = 'denied', permission_version = permission_version + 1, updated_at = ? " +
          "WHERE permission_id = ? AND owner_id = ? AND status = 'pending'"
        ).bind(now, permissionId, ownerId),
        audit("denied")
      ];
    } else {
      statements = [
        db.prepare(
          "UPDATE app_permissions SET status = 'revoked', revoked_at = ?, permission_version = permission_version + 1, updated_at = ? " +
          "WHERE permission_id = ? AND owner_id = ? AND status IN ('approved','pending')"
        ).bind(now, now, permissionId, ownerId),
        audit("revoked"),
        db.prepare(
          "UPDATE app_permission_tasks SET status = 'cancelled', updated_at = ? " +
          "WHERE permission_id = ? AND owner_id = ? AND status = 'running' AND changes() = 1"
        ).bind(now, permissionId, ownerId)
      ];
    }
    const result = await db.batch(statements);
    return (result[0]?.meta?.changes || 0) === 1;
  } catch {
    return false;
  }
}


/**
 * Expire one approved grant exactly once. The audit insert and task
 * cancellation are conditional on the immediately preceding statement,
 * preventing concurrent permission-list requests from duplicating expiry events.
 */
export async function expireAppPermission(
  db: D1Database | undefined,
  permissionId: string,
  ownerId: string,
  now: string
): Promise<boolean> {
  if (!db || !nonEmpty(permissionId) || !nonEmpty(ownerId) ||
      !Number.isFinite(Date.parse(now)) || new Date(now).toISOString() !== now) return false;
  const result = await db.batch([
    db.prepare(
      "UPDATE app_permissions SET status = 'expired', permission_version = permission_version + 1, updated_at = ? " +
      "WHERE permission_id = ? AND owner_id = ? AND status = 'approved' AND expires_at <= ?"
    ).bind(now, permissionId, ownerId, now),
    db.prepare(
      "INSERT INTO app_permission_audit (audit_id, permission_id, owner_id, event, occurred_at) " +
      "SELECT ?, ?, ?, 'expired', ? WHERE changes() = 1"
    ).bind(crypto.randomUUID(), permissionId, ownerId, now),
    db.prepare(
      "UPDATE app_permission_tasks SET status = 'cancelled', updated_at = ? " +
      "WHERE permission_id = ? AND owner_id = ? AND status = 'running' AND changes() = 1"
    ).bind(now, permissionId, ownerId)
  ]);
  return (result[0]?.meta?.changes || 0) === 1;
}
