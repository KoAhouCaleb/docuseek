import * as fs from 'node:fs';
import * as path from 'node:path';

interface McpJsonFile {
  mcpServers?: Record<string, unknown>;
  [key: string]: unknown;
}

/**
 * Auto-writes/edits the workspace's `.mcp.json` (Claude Code's project-scoped MCP config
 * format) with an entry pointing at this extension's embedded Streamable HTTP MCP server, so
 * the user doesn't have to hand-edit JSON (spec: user decision #6).
 *
 * NOTE: verify this file format/location against current Claude Code docs before relying on
 * it in production — config formats for MCP clients can change between versions.
 */
export function writeMcpClientConfig(workspaceRoot: string, port: number): { path: string } {
  const configPath = path.join(workspaceRoot, '.mcp.json');

  let existing: McpJsonFile = {};
  try {
    existing = JSON.parse(fs.readFileSync(configPath, 'utf8')) as McpJsonFile;
  } catch {
    existing = {};
  }

  existing.mcpServers = {
    ...existing.mcpServers,
    docuseek: {
      type: 'http',
      url: `http://127.0.0.1:${port}/mcp`,
    },
  };

  fs.writeFileSync(configPath, JSON.stringify(existing, null, 2) + '\n', 'utf8');
  return { path: configPath };
}
