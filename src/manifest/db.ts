import Database from 'better-sqlite3';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS entities (
  key TEXT PRIMARY KEY,
  file_path TEXT NOT NULL,
  qualified_name TEXT NOT NULL,
  kind TEXT NOT NULL,
  docstring_hash TEXT NOT NULL,
  ragflow_dataset_id TEXT NOT NULL,
  ragflow_document_id TEXT NOT NULL,
  ragflow_chunk_id TEXT NOT NULL,
  code_snapshot TEXT NOT NULL,
  start_line INTEGER NOT NULL,
  end_line INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_entities_file_path ON entities(file_path);
CREATE INDEX IF NOT EXISTS idx_entities_chunk_id ON entities(ragflow_chunk_id);

CREATE TABLE IF NOT EXISTS file_documents (
  file_path TEXT PRIMARY KEY,
  ragflow_document_id TEXT NOT NULL
);
`;

export function openDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.exec(SCHEMA);
  return db;
}
