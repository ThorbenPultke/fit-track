import {
  SYNC_PROTOCOL,
  apiErrorSchema,
  epochChangedSchema,
  syncRequestSchema,
  syncResponseSchema,
} from '@fit-track/contracts';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Database } from '../../db/database.ts';
import { synchronizeProfile } from './service.ts';

export const syncRoutes: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  app.post(
    '/profiles/:profileId/sync',
    {
      schema: {
        params: z.object({ profileId: z.uuid() }),
        body: syncRequestSchema,
        response: {
          200: syncResponseSchema,
          404: apiErrorSchema,
          409: epochChangedSchema,
          426: apiErrorSchema,
        },
      },
      // Checked before the body, whose shape may differ between protocol versions.
      preValidation: async (request, reply) => {
        const body = request.body as { protocol?: unknown } | null;
        if (body?.protocol !== SYNC_PROTOCOL) {
          return reply.code(426).send({ code: 'protocol_not_supported' });
        }
      },
    },
    async (request, reply) => {
      const result = await synchronizeProfile(db, request.params.profileId, request.body);
      switch (result.kind) {
        case 'ok':
          return result.response;
        case 'epoch_changed':
          return reply.code(409).send({ code: 'epoch_changed' as const, epoch: result.epoch });
        case 'profile_not_found':
          return reply.code(404).send({ code: 'profile_not_found' });
      }
    },
  );
};
