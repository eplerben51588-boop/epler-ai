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
