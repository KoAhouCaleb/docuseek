export type EntityKind = 'class' | 'function' | 'method';

export interface EntityRecord {
  key: string;
  filePath: string;
  qualifiedName: string;
  kind: EntityKind;
  docstringHash: string;
  ragflowDatasetId: string;
  ragflowDocumentId: string;
  ragflowChunkId: string;
  codeSnapshot: string;
  startLine: number;
  endLine: number;
  updatedAt: number;
}
