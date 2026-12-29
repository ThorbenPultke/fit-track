import Fastify, { type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Database } from './db/database.ts';
import { guardHosts } from './host-guard.ts';
import { agentRoutes } from './modules/agents/routes.ts';
import { mcpRoutes } from './modules/mcp/routes.ts';
import { profileRoutes } from './modules/profiles/routes.ts';
import { syncRoutes } from './modules/sync/routes.ts';
import { updateRoutes, type UpdateOptions } from './modules/updates/routes.ts';
import { systemRoutes, type SystemOptions } from './modules/system/routes.ts';

export interface AppOptions extends SystemOptions, UpdateOptions {
  db: Database;
  allowedHosts: string[];
}

export function buildApp(options: AppOptions, serverOptions: FastifyServerOptions = {}) {
  const { db, allowedHosts, updaterUrl, ...system } = options;
  // Fits a full batch of the longest notes.
  const app = Fastify({ bodyLimit: 5 * 1024 * 1024, ...serverOptions });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // Plain text would let other websites send requests without a CORS check.
  app.removeContentTypeParser('text/plain');
  guardHosts(app, allowedHosts);

  app.register(systemRoutes, { prefix: '/api', ...system });
  app.register(profileRoutes, { prefix: '/api', db });
  app.register(syncRoutes, { prefix: '/api', db });
  app.register(agentRoutes, { prefix: '/api', db });
  app.register(mcpRoutes, { prefix: '/api', db, version: options.version });
  app.register(updateRoutes, { prefix: '/api', updaterUrl });
  return app;
}
