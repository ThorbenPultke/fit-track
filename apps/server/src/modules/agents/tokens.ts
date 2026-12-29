import { createHash, randomBytes } from 'node:crypto';
import type { AgentInput, NewAgent } from '@fit-track/contracts';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { Database } from '../../db/database.ts';
import { agents } from '../../db/schema.ts';

export const agentColumns = {
  id: agents.id,
  name: agents.name,
  createdAt: agents.createdAt,
  lastUsedAt: agents.lastUsedAt,
};

export interface AgentAccess {
  id: string;
  profileId: string;
  name: string;
  timeZone: string;
}

/** The token is random enough that a fast hash is safe. */
const hash = (token: string) => createHash('sha256').update(token).digest('hex');

export async function createAgent(
  db: Database,
  profileId: string,
  input: AgentInput,
): Promise<NewAgent> {
  const token = `fittrack_${randomBytes(32).toString('base64url')}`;
  const [agent] = await db
    .insert(agents)
    .values({ ...input, profileId, tokenHash: hash(token) })
    .returning(agentColumns);
  if (!agent) throw new Error('The agent was not saved.');
  return { agent, token };
}

export async function findAgent(
  db: Database,
  authorization: string | undefined,
): Promise<AgentAccess | null> {
  const token = /^Bearer +(\S+)$/i.exec(authorization ?? '')?.[1];
  if (!token) return null;
  const { id, profileId, name, timeZone } = agents;
  const [agent] = await db
    .select({ id, profileId, name, timeZone })
    .from(agents)
    .where(eq(agents.tokenHash, hash(token)));
  if (!agent) return null;
  // Once a minute is exact enough and saves writes.
  await db
    .update(agents)
    .set({ lastUsedAt: new Date().toISOString() })
    .where(
      and(
        eq(agents.id, agent.id),
        or(isNull(agents.lastUsedAt), lt(agents.lastUsedAt, sql`now() - interval '1 minute'`)),
      ),
    );
  return agent;
}
