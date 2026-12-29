import {
  agentInputSchema,
  agentSchema,
  apiErrorSchema,
  newAgentSchema,
} from '@fit-track/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Database } from '../../db/database.ts';
import { agents, profiles } from '../../db/schema.ts';
import { agentColumns, createAgent } from './tokens.ts';

const profileParams = z.object({ id: z.uuid() });

export const agentRoutes: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  app.get(
    '/profiles/:id/agents',
    { schema: { params: profileParams, response: { 200: z.array(agentSchema) } } },
    (request) =>
      db
        .select(agentColumns)
        .from(agents)
        .where(eq(agents.profileId, request.params.id))
        .orderBy(asc(agents.createdAt)),
  );

  app.post(
    '/profiles/:id/agents',
    {
      schema: {
        params: profileParams,
        body: agentInputSchema,
        response: { 201: newAgentSchema, 404: apiErrorSchema },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const known = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, id));
      if (known.length === 0) return reply.code(404).send({ code: 'profile_not_found' });
      return reply.code(201).send(await createAgent(db, id, request.body));
    },
  );

  /** Locks the agent out at once. Repeating it is fine. */
  app.delete(
    '/profiles/:id/agents/:agentId',
    {
      schema: {
        params: profileParams.extend({ agentId: z.uuid() }),
        response: { 204: z.undefined() },
      },
    },
    async (request, reply) => {
      const { id, agentId } = request.params;
      await db.delete(agents).where(and(eq(agents.profileId, id), eq(agents.id, agentId)));
      return reply.code(204).send();
    },
  );
};
