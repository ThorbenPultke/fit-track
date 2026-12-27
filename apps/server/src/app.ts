import Fastify, { type FastifyServerOptions } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { systemRoutes, type SystemOptions } from './modules/system/routes.ts';

export function buildApp(options: SystemOptions, serverOptions: FastifyServerOptions = {}) {
  const app = Fastify(serverOptions);
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.register(systemRoutes, { prefix: '/api', ...options });
  return app;
}
