-- Owner-controlled research knowledge graph. Saving is always an explicit owner action.
CREATE TABLE IF NOT EXISTS knowledge_nodes (
  node_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  report_id TEXT,
  node_type TEXT NOT NULL CHECK (node_type IN ('report','finding','source')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 240),
  content TEXT NOT NULL CHECK (length(content) <= 4000),
  source_url TEXT,
  created_at TEXT NOT NULL,
  CHECK (source_url IS NULL OR (length(source_url) <= 2048 AND source_url LIKE 'https://%'))
);
CREATE INDEX IF NOT EXISTS idx_knowledge_nodes_owner_created
  ON knowledge_nodes(owner_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_knowledge_nodes_owner_report
  ON knowledge_nodes(owner_id, report_id);
CREATE TABLE IF NOT EXISTS knowledge_edges (
  edge_id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  from_node_id TEXT NOT NULL REFERENCES knowledge_nodes(node_id) ON DELETE CASCADE,
  to_node_id TEXT NOT NULL REFERENCES knowledge_nodes(node_id) ON DELETE CASCADE,
  relation TEXT NOT NULL CHECK (relation IN ('contains','cites')),
  created_at TEXT NOT NULL,
  UNIQUE(owner_id, from_node_id, to_node_id, relation)
);
CREATE INDEX IF NOT EXISTS idx_knowledge_edges_owner
  ON knowledge_edges(owner_id, from_node_id);
