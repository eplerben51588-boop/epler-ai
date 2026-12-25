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

export async function checkActiveAppPermission(
  db: D1Database | undefined,
  scope: AppPermissionScope,
  now = new Date()
): Promise<AppPermissionCheck> {
  if (!db) return { allowed: false, reason: "Permission storage is not configured." };
  const row = await db.prepare(
    "SELECT provider, account_id, data_categories_json, status, permission_version, expires_at FROM app_permissions WHERE permission_id = ? AND owner_id = ? LIMIT 1"
  ).bind(scope.permissionId, scope.ownerId).first<{
    provider: string; account_id: string; data_categories_json: string;
    status: string; permission_version: number; expires_at: string | null;
  }>();
  if (!row) return { allowed: false, reason: "Permission grant was not found." };
  if (row.provider !== scope.provider || row.account_id !== scope.accountId) {
    return { allowed: false, reason: "Permission does not match this service and account." };
  }
  if (row.status !== "approved") return { allowed: false, reason: "Permission is not active." };
  if (!row.expires_at || Date.parse(row.expires_at) <= now.getTime()) {
    return { allowed: false, reason: "Permission has expired." };
  }
  let categories: unknown;
  try { categories = JSON.parse(row.data_categories_json); } catch {
    return { allowed: false, reason: "Permission scope is invalid." };
  }
  if (!Array.isArray(categories) || !categories.includes(scope.dataCategory)) {
    return { allowed: false, reason: "This data category was not approved." };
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
  const current = await checkActiveAppPermission(db, scope);
  return current.allowed && current.permissionVersion === expectedVersion;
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
  if (!db) return false;
  const timestamp = now.toISOString();
  const result = await db.prepare(
    "INSERT INTO app_permission_tasks (task_id, permission_id, owner_id, permission_version, status, started_at, updated_at) SELECT ?, permission_id, owner_id, ?, 'running', ?, ? FROM app_permissions WHERE permission_id = ? AND owner_id = ? AND provider = ? AND account_id = ? AND status = 'approved' AND permission_version = ? AND expires_at > ? AND EXISTS (SELECT 1 FROM app_permissions WHERE permission_id = ? AND owner_id = ? AND provider = ? AND account_id = ? AND status = 'approved' AND permission_version = ? AND expires_at > ?)"
  ).bind(
    taskId, permissionVersion, timestamp, timestamp, scope.permissionId, scope.ownerId,
    scope.provider, scope.accountId, permissionVersion, timestamp, scope.permissionId,
    scope.ownerId, scope.provider, scope.accountId, permissionVersion, timestamp
  ).run();
  return result.meta.changes === 1;
}

export async function isPermissionTaskActive(
  db: D1Database | undefined,
  taskId: string,
  ownerId: string,
  permissionVersion: number
): Promise<boolean> {
  if (!db) return false;
  const task = await db.prepare(
    "SELECT t.status AS task_status, t.permission_version, p.status AS permission_status, p.permission_version AS current_version, p.expires_at FROM app_permission_tasks t JOIN app_permissions p ON p.permission_id = t.permission_id AND p.owner_id = t.owner_id WHERE t.task_id = ? AND t.owner_id = ? LIMIT 1"
  ).bind(taskId, ownerId).first<{
    task_status: string; permission_version: number; permission_status: string;
    current_version: number; expires_at: string | null;
  }>();
  return !!task && task.task_status === "running" && task.permission_status === "approved" &&
    task.permission_version === permissionVersion && task.current_version === permissionVersion &&
    !!task.expires_at && Date.parse(task.expires_at) > Date.now();
}


const FINANCIAL_PERMISSION_PROVIDERS = new Set([
  "coinsph", "maya", "gcash", "binance", "bybit", "okx", "kraken",
  "coinbase", "interactive-brokers", "etoro"
]);
const FINANCIAL_READ_CATEGORIES = new Set([
  "balances", "transactions", "positions", "order_history", "market_data"
]);

/**
 * Keep financial information scopes on financial providers only. Financial
 * providers may additionally expose a basic profile scope, but never inbox,
 * messaging, publishing, or other unrelated app permissions.
 */
export function isValidAppPermissionCategorySet(provider: string, categories: string[]): boolean {
  if (!categories.length || new Set(categories).size !== categories.length) return false;
  if (FINANCIAL_PERMISSION_PROVIDERS.has(provider)) {
    return categories.every(category => category === "profile" || FINANCIAL_READ_CATEGORIES.has(category));
  }
  return categories.every(category => !FINANCIAL_READ_CATEGORIES.has(category));
}
