import { profileInputSchema, profileSchema } from '@fit-track/contracts';
import { asc, eq } from 'drizzle-orm';
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { Database } from '../../db/database.ts';
import { profiles } from '../../db/schema.ts';

const columns = { id: profiles.id, name: profiles.name };

export const profileRoutes: FastifyPluginAsyncZod<{ db: Database }> = async (app, { db }) => {
  app.get('/profiles', { schema: { response: { 200: z.array(profileSchema) } } }, () =>
    db.select(columns).from(profiles).orderBy(asc(profiles.createdAt)),
  );

  // The client chooses the id, so a repeated request cannot create a second profile.
  app.put(
    '/profiles/:id',
    {
      schema: {
        params: z.object({ id: z.uuid() }),
        body: profileInputSchema,
        response: { 200: profileSchema },
      },
    },
    async (request) => {
      const profile = { id: request.params.id, name: request.body.name };
      await db
        .insert(profiles)
        .values(profile)
        .onConflictDoUpdate({ target: profiles.id, set: { name: profile.name } });
      return profile;
    },
  );

  /** Also deletes everything in the profile. Repeating it is fine. */
  app.delete(
    '/profiles/:id',
    { schema: { params: z.object({ id: z.uuid() }), response: { 204: z.undefined() } } },
    async (request, reply) => {
      await db.delete(profiles).where(eq(profiles.id, request.params.id));
      return reply.code(204).send();
    },
  );
};
