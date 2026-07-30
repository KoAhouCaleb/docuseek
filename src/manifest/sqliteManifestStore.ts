import type Database from 'better-sqlite3';
import { openDatabase } from './db';
import type { ManifestStore } from './manifestStore';
import type { EntityKind, EntityRecord } from './types';

interface EntityRow {
  key: string;
  file_path: string;
  qualified_name: string;
  kind: EntityKind;
  docstring_hash: string;
  ragflow_dataset_id: string;
  ragflow_document_id: string;
  ragflow_chunk_id: string;
  code_snapshot: string;
  start_line: number;
  end_line: number;
  updated_at: number;
}

function rowToRecord(row: EntityRow): EntityRecord {
  return {
    key: row.key,
    filePath: row.file_path,
    qualifiedName: row.qualified_name,
    kind: row.kind,
    docstringHash: row.docstring_hash,
    ragflowDatasetId: row.ragflow_dataset_id,
    ragflowDocumentId: row.ragflow_document_id,
    ragflowChunkId: row.ragflow_chunk_id,
    codeSnapshot: row.code_snapshot,
    startLine: row.start_line,
    endLine: row.end_line,
    updatedAt: row.updated_at,
  };
}

export class SqliteManifestStore implements ManifestStore {
  private readonly db: Database.Database;

  constructor(dbPath: string) {
    this.db = openDatabase(dbPath);
  }

  getByKey(key: string): EntityRecord | undefined {
    const row = this.db.prepare('SELECT * FROM entities WHERE key = ?').get(key) as EntityRow | undefined;
    return row ? rowToRecord(row) : undefined;
  }

  getAllForFile(filePath: string): EntityRecord[] {
    const rows = this.db.prepare('SELECT * FROM entities WHERE file_path = ?').all(filePath) as EntityRow[];
    return rows.map(rowToRecord);
  }

  getByChunkId(chunkId: string): EntityRecord | undefined {
    const row = this.db.prepare('SELECT * FROM entities WHERE ragflow_chunk_id = ?').get(chunkId) as
      | EntityRow
      | undefined;
    return row ? rowToRecord(row) : undefined;
  }

  upsert(record: EntityRecord): void {
    this.db
      .prepare(
        `INSERT INTO entities (key, file_path, qualified_name, kind, docstring_hash, ragflow_dataset_id, ragflow_document_id, ragflow_chunk_id, code_snapshot, start_line, end_line, updated_at)
         VALUES (@key, @filePath, @qualifiedName, @kind, @docstringHash, @ragflowDatasetId, @ragflowDocumentId, @ragflowChunkId, @codeSnapshot, @startLine, @endLine, @updatedAt)
         ON CONFLICT(key) DO UPDATE SET
           file_path = excluded.file_path,
           qualified_name = excluded.qualified_name,
           kind = excluded.kind,
           docstring_hash = excluded.docstring_hash,
           ragflow_dataset_id = excluded.ragflow_dataset_id,
           ragflow_document_id = excluded.ragflow_document_id,
           ragflow_chunk_id = excluded.ragflow_chunk_id,
           code_snapshot = excluded.code_snapshot,
           start_line = excluded.start_line,
           end_line = excluded.end_line,
           updated_at = excluded.updated_at`,
      )
      .run(record);
  }

  delete(key: string): void {
    this.db.prepare('DELETE FROM entities WHERE key = ?').run(key);
  }

  deleteAllForFile(filePath: string): void {
    this.db.prepare('DELETE FROM entities WHERE file_path = ?').run(filePath);
  }

  getFileDocumentId(filePath: string): string | undefined {
    const row = this.db.prepare('SELECT ragflow_document_id FROM file_documents WHERE file_path = ?').get(filePath) as
      | { ragflow_document_id: string }
      | undefined;
    return row?.ragflow_document_id;
  }

  setFileDocumentId(filePath: string, documentId: string): void {
    this.db
      .prepare(
        `INSERT INTO file_documents (file_path, ragflow_document_id) VALUES (?, ?)
         ON CONFLICT(file_path) DO UPDATE SET ragflow_document_id = excluded.ragflow_document_id`,
      )
      .run(filePath, documentId);
  }

  close(): void {
    this.db.close();
  }
}
