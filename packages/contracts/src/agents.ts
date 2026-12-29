import { z } from 'zod';

export const agentInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  /** Of the device that connects the agent, so that dates in answers match the diary. */
  timeZone: z.string().max(60).refine(isTimeZone),
});

export type AgentInput = z.infer<typeof agentInputSchema>;

export const agentSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});

export type Agent = z.infer<typeof agentSchema>;

/** The token is only ever sent once, right after it was created. */
export const newAgentSchema = z.object({ agent: agentSchema, token: z.string() });

export type NewAgent = z.infer<typeof newAgentSchema>;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
