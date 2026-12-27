import { healthSchema } from '@fit-track/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';

export interface SystemOptions {
  version: string;
  pingDatabase: () => Promise<void>;
}

export const systemRoutes: FastifyPluginAsyncZod<SystemOptions> = async (app, options) => {
  app.get(
    '/health',
    { schema: { response: { 200: healthSchema, 503: healthSchema } } },
    async (request, reply) => {
      try {
        await options.pingDatabase();
        return { status: 'ok' as const, database: 'up' as const, version: options.version };
      } catch (error) {
        request.log.error(error, 'database is unreachable');
        reply.code(503);
        return { status: 'degraded' as const, database: 'down' as const, version: options.version };
      }
    },
  );
};
