import * as http from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { searchCodebase, searchCodebaseInputShape, type SearchCodebaseDeps } from './tools/searchCodebase';
import { logger } from '../util/logger';

export interface McpServerHandle {
  port: number;
  stop(): Promise<void>;
}

/**
 * Runs the embedded MCP server inside the extension host as a Streamable HTTP endpoint,
 * bound to localhost only (spec §6). Stateless: a fresh transport session per request is not
 * required by our single `search_codebase` tool, so sessionIdGenerator is left undefined.
 */
export async function startMcpServer(port: number, deps: SearchCodebaseDeps): Promise<McpServerHandle> {
  const mcpServer = new McpServer({ name: 'docuseek', version: '0.0.1' });

  mcpServer.registerTool(
    'search_codebase',
    {
      title: 'Search codebase',
      description:
        'Semantically search this codebase (or an allow-listed external project) by natural-language intent, and get back the matching docstring plus the actual current code, file path, and line range.',
      inputSchema: searchCodebaseInputShape,
    },
    async ({ query, project }) => {
      const results = await searchCodebase({ query, project }, deps);
      return { content: [{ type: 'text', text: JSON.stringify(results, null, 2) }] };
    },
  );

  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await mcpServer.connect(transport);

  const httpServer = http.createServer((req, res) => {
    transport.handleRequest(req, res).catch((err: unknown) => {
      logger.error('MCP request handling failed', err);
      if (!res.headersSent) {
        res.writeHead(500).end();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(port, '127.0.0.1', () => resolve());
  });

  logger.info(`MCP server listening on http://127.0.0.1:${port}/mcp`);

  return {
    port,
    async stop() {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      await transport.close();
    },
  };
}
