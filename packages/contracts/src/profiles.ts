import { z } from 'zod';

export const profileInputSchema = z.object({ name: z.string().trim().min(1).max(60) });

export const profileSchema = profileInputSchema.extend({ id: z.uuid() });

export type Profile = z.infer<typeof profileSchema>;
