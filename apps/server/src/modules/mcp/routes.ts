import { createMcpHandler } from '@modelcontextprotocol/server';
import type { FastifyPluginAsync } from 'fastify';
import type { Database } from '../../db/database.ts';
import { findAgent, type AgentAccess } from '../agents/tokens.ts';
import { createMcpServer } from './server.ts';

/** Any MCP client can connect here with the token of an agent. */
export const mcpRoutes: FastifyPluginAsync<{ db: Database; version: string }> = async (
  app,
  { db, version },
) => {
  const agents = new WeakMap<Request, AgentAccess>();
  const handler = createMcpHandler(
    ({ requestInfo }) => {
      const agent = requestInfo && agents.get(requestInfo);
      if (!agent) throw new Error('The request has no agent.');
      return createMcpServer(db, agent, version);
    },
    { onerror: (error) => app.log.warn(error) },
  );
  app.addHook('onClose', () => handler.close());

  app.route({
    method: ['GET', 'POST', 'DELETE'],
    url: '/mcp',
    handler: async (request, reply) => {
      const agent = await findAgent(db, request.headers.authorization);
      if (!agent) {
        return reply
          .code(401)
          .header('www-authenticate', 'Bearer realm="fit-track"')
          .send({ code: 'invalid_token' });
      }
      const headers = new Headers();
      for (const [name, value] of Object.entries(request.headers)) {
        // The token has done its job, and the body is passed on already parsed.
        if (name === 'authorization' || name === 'content-length' || value === undefined) continue;
        headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const hasBody = request.method === 'POST';
      const forwarded = new Request('http://fit-track/api/mcp', {
        method: request.method,
        headers,
        ...(hasBody && { body: JSON.stringify(request.body ?? null) }),
      });
      agents.set(forwarded, agent);
      return reply.send(
        await handler.fetch(forwarded, hasBody ? { parsedBody: request.body } : undefined),
      );
    },
  });
};
