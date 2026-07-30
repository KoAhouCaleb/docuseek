import { z } from 'zod';
import type { RagflowClient } from '../../ragflow/client';
import type { ManifestStore } from '../../manifest/manifestStore';
import type { ExternalProjectStore } from '../../config/projectConfig';
import type { SecretStore } from '../../config/secrets';
import { HttpRagflowClient } from '../../ragflow/httpClient';
import { resolveChunks, type ResolvedSearchResult } from '../resolver';

export const searchCodebaseInputShape = {
  query: z.string().describe('Natural-language description of the code/behavior to find.'),
  project: z
    .string()
    .optional()
    .describe('Name of an allow-listed external project to search instead of the current workspace.'),
};

export interface SearchCodebaseDeps {
  ownDatasetId: string;
  ownClient: RagflowClient;
  ownManifest: ManifestStore;
  externalProjects: ExternalProjectStore;
  secrets: SecretStore;
}

/**
 * search_codebase(query, project?): defaults to the current workspace's dataset; when
 * `project` is given, looks up the allow-listed external project config and issues a
 * retrieve()-only call against it (spec §6) — external projects never receive write calls
 * from this tool, enforced here at the application level since RAGFlow API keys have no
 * built-in read-only scope.
 */
export async function searchCodebase(
  { query, project }: { query: string; project?: string },
  deps: SearchCodebaseDeps,
): Promise<ResolvedSearchResult[]> {
  if (!project) {
    const chunks = await deps.ownClient.retrieve({ datasetIds: [deps.ownDatasetId], question: query });
    return resolveChunks(deps.ownManifest, chunks);
  }

  const externalConfig = deps.externalProjects.get(project);
  if (!externalConfig) {
    throw new Error(`Unknown external project '${project}' — add it via the DocuSeek configuration panel first.`);
  }

  const apiKey = await deps.secrets.getApiKey(project);
  if (!apiKey) {
    throw new Error(`No API key configured for external project '${project}'.`);
  }

  // A fresh read-only client per external call — this code path must never call any
  // write endpoint (addChunk/deleteChunks/uploadDocument/etc.) on external projects.
  const externalClient = new HttpRagflowClient({ baseUrl: externalConfig.baseUrl, apiKey });
  const chunks = await externalClient.retrieve({ datasetIds: [externalConfig.datasetId], question: query });

  // External projects have no local manifest to resolve code snapshots from (the manifest is
  // per-workspace); return docstring + chunk metadata only, without a resolved code body.
  return chunks.map((chunk) => ({
    docstring: chunk.content,
    code: '',
    filePath: '',
    startLine: 0,
    endLine: 0,
    qualifiedName: '',
  }));
}
