export interface NewUserMemory {
  memoryId: string;
  ownerId: string;
  category: "profile" | "preference" | "project" | "note";
  title: string;
  content: string;
  now: string;
}

/**
 * Insert one owner memory only while the owner is below the 100-item cap.
 * The count check is part of the INSERT statement, so concurrent requests
 * cannot both pass a separate SELECT and exceed the account limit.
 */
export async function insertUserMemoryWithinLimit(
  db: D1Database | undefined,
  memory: NewUserMemory
): Promise<boolean> {
  if (!db || !memory.memoryId.trim() || !memory.ownerId.trim() ||
      !["profile", "preference", "project", "note"].includes(memory.category) ||
      !memory.title.trim() || memory.title.length > 120 ||
      !memory.content.trim() || memory.content.length > 4000 ||
      !Number.isFinite(Date.parse(memory.now)) ||
      new Date(memory.now).toISOString() !== memory.now) return false;

  const result = await db.prepare(
    "INSERT INTO user_memory (memory_id, owner_id, category, title, content, created_at, updated_at) " +
    "SELECT ?, ?, ?, ?, ?, ?, ? " +
    "WHERE (SELECT COUNT(*) FROM user_memory WHERE owner_id = ?) < 100"
  ).bind(
    memory.memoryId, memory.ownerId, memory.category, memory.title,
    memory.content, memory.now, memory.now, memory.ownerId
  ).run();
  return result.meta.changes === 1;
}
