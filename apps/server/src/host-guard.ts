import type { FastifyInstance } from 'fastify';

function hostnameOf(url: string): string | null {
  return URL.canParse(url) ? new URL(url).hostname : null;
}

/**
 * Profiles have no password, so any website opened at home could otherwise call this API through
 * the visitor's browser. Only requests to, and from pages on, the configured hosts are accepted.
 */
export function guardHosts(app: FastifyInstance, allowedHosts: string[]) {
  const allowed = new Set(allowedHosts);

  app.addHook('onRequest', async (request, reply) => {
    if (request.routeOptions.url === '/api/health') return;
    const host = hostnameOf(`http://${request.headers.host ?? ''}`);
    const { origin } = request.headers;
    const originHost = origin === undefined ? host : hostnameOf(origin);
    if (host && originHost && allowed.has(host) && allowed.has(originHost)) return;
    return reply.code(403).send({ code: 'host_not_allowed' });
  });
}
