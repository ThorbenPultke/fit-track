import { cloudConnectSchema, updateActions, updateStatusSchema } from '@fit-track/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

export interface UpdateOptions {
  /** Address of the updater container. Without it the app hides everything about updates. */
  updaterUrl: string | undefined;
}

const problemSchema = z.object({ code: z.enum(['updater_unavailable', 'updater_busy']) });

/** Passes a fixed set of requests on to the updater, which browsers cannot reach. */
export const updateRoutes: FastifyPluginAsyncZod<UpdateOptions> = async (app, { updaterUrl }) => {
  const response = { 200: updateStatusSchema, 409: problemSchema, 503: problemSchema };

  async function ask(path: string, method: 'GET' | 'POST', content?: object) {
    if (!updaterUrl) return { status: 503, body: { code: 'updater_unavailable' as const } };
    try {
      const answer = await fetch(updaterUrl + path, {
        method,
        ...(content && { body: JSON.stringify(content) }),
        signal: AbortSignal.timeout(60_000),
      });
      if (answer.status === 409) return { status: 409, body: { code: 'updater_busy' as const } };
      if (!answer.ok) throw new Error(`The updater answered ${answer.status}`);
      return { status: 200, body: updateStatusSchema.parse(await answer.json()) };
    } catch (error) {
      app.log.warn(error, 'updater is unavailable');
      return { status: 503, body: { code: 'updater_unavailable' as const } };
    }
  }

  app.get('/updates', { schema: { response } }, async (_request, reply) => {
    const { status, body } = await ask('/status', 'GET');
    return reply.code(status as 200).send(body as never);
  });

  app.post(
    '/updates/cloud-connect',
    { schema: { body: cloudConnectSchema, response } },
    async (request, reply) => {
      const { status, body } = await ask('/cloud-connect', 'POST', request.body);
      return reply.code(status as 200).send(body as never);
    },
  );

  app.post(
    '/updates/:action',
    { schema: { params: z.object({ action: z.enum(updateActions) }), response } },
    async (request, reply) => {
      const { status, body } = await ask(`/${request.params.action}`, 'POST');
      return reply.code(status as 200).send(body as never);
    },
  );
};
