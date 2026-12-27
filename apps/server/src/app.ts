import Fastify, { type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Database } from './db/database.ts';
import { guardHosts } from './host-guard.ts';
import { profileRoutes } from './modules/profiles/routes.ts';
import { syncRoutes } from './modules/sync/routes.ts';
import { systemRoutes, type SystemOptions } from './modules/system/routes.ts';

export interface AppOptions extends SystemOptions {
  db: Database;
  allowedHosts: string[];
}

export function buildApp(options: AppOptions, serverOptions: FastifyServerOptions = {}) {
  const { db, allowedHosts, ...system } = options;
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
  return app;
}
