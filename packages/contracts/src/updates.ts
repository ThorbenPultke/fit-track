import { z } from 'zod';

export const updatePhases = ['download', 'backup', 'install', 'rollback'] as const;

export const updateStatusSchema = z.object({
  current: z.string().nullable(),
  /** The newest release if it is newer than the running one. */
  latest: z.string().nullable(),
  /** Notes of every release after the running one, newest first, as Markdown. */
  notes: z.array(z.object({ version: z.string(), body: z.string() })),
  /**
   * manual: the release needs changes to the Compose file.
   * pinned: FIT_TRACK_VERSION names a fixed version.
   */
  action: z.enum(['none', 'update', 'manual', 'pinned']),
  phase: z.enum(updatePhases).nullable(),
  last: z
    .object({
      version: z.string(),
      result: z.enum(['updated', 'rolled_back', 'failed']),
      at: z.string(),
    })
    .nullable(),
  checkFailed: z.boolean(),
  /** The latest backup. */
  backup: z.object({ at: z.string(), bytes: z.number() }).nullable(),
  backupFailed: z.boolean(),
});

export const updateActions = ['check', 'backup', 'update'] as const;

export type UpdateStatus = z.infer<typeof updateStatusSchema>;
