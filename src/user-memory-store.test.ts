import { describe, expect, it, vi } from "vitest";
import { insertUserMemoryWithinLimit, type NewUserMemory } from "./user-memory-store";

function memoryDb(changes: number) {
  const run = vi.fn(async () => ({ success: true, meta: { changes } }));
  const bind = vi.fn(() => ({ run }));
  const prepare = vi.fn(() => ({ bind }));
  return {
    db: { prepare } as unknown as D1Database,
    prepare,
    bind,
    run
  };
}

const validMemory: NewUserMemory = {
  memoryId: "memory-1",
  ownerId: "owner-1",
  category: "note",
  title: "Project note",
  content: "Remember to test the preview.",
  now: "2026-12-28T12:00:00.000Z"
};

describe("atomic owner memory limit", () => {
  it("inserts only when the owner is below the 100-memory cap", async () => {
    const mock = memoryDb(1);
    await expect(insertUserMemoryWithinLimit(mock.db, validMemory)).resolves.toBe(true);
    expect(mock.prepare).toHaveBeenCalledWith(expect.stringContaining(
      "WHERE (SELECT COUNT(*) FROM user_memory WHERE owner_id = ?) < 100"
    ));
    expect(mock.bind).toHaveBeenCalledWith(
      "memory-1", "owner-1", "note", "Project note",
      "Remember to test the preview.", validMemory.now, validMemory.now, "owner-1"
    );
  });

  it("returns false when the atomic insert finds the account limit already reached", async () => {
    const mock = memoryDb(0);
    await expect(insertUserMemoryWithinLimit(mock.db, validMemory)).resolves.toBe(false);
    expect(mock.run).toHaveBeenCalledOnce();
  });

  it("rejects invalid input before touching the database", async () => {
    const mock = memoryDb(1);
    await expect(insertUserMemoryWithinLimit(mock.db, { ...validMemory, title: " " })).resolves.toBe(false);
    await expect(insertUserMemoryWithinLimit(mock.db, { ...validMemory, category: "secret" as NewUserMemory["category"] })).resolves.toBe(false);
    await expect(insertUserMemoryWithinLimit(mock.db, { ...validMemory, now: "not-a-date" })).resolves.toBe(false);
    expect(mock.prepare).not.toHaveBeenCalled();
  });

  it("fails closed when storage is unavailable", async () => {
    await expect(insertUserMemoryWithinLimit(undefined, validMemory)).resolves.toBe(false);
  });
});
