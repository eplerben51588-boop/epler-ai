(function (root) {
  function filterMemories(memories, query) {
    const records = Array.isArray(memories) ? memories : [];
    const normalized = typeof query === "string" ? query.trim().toLocaleLowerCase() : "";
    if (!normalized) return records;
    return records.filter(memory =>
      [memory && memory.title, memory && memory.category, memory && memory.content].some(value =>
        String(value || "").toLocaleLowerCase().includes(normalized)
      )
    );
  }
  root.EplerMemorySearch = Object.freeze({ filterMemories });
})(globalThis);
