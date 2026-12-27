import { z } from 'zod';

export const updatePhases = ['download', 'backup', 'install', 'rollback'] as const;

export const cloudStatusSchema = z.object({
  /** expired: the user has to sign in again. */
  state: z.enum(['off', 'connecting', 'connected', 'expired']),
  clientId: z.string().nullable(),
  /** What to enter at Microsoft while connecting. */
  code: z.object({ userCode: z.string(), url: z.url(), expiresAt: z.string() }).nullable(),
  lastUpload: z.string().nullable(),
  /** Backups in OneDrive. */
  files: z.number(),
  failed: z.boolean(),
});

export type CloudStatus = z.infer<typeof cloudStatusSchema>;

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
  /** Copies in OneDrive. Missing while an older updater is running. */
  cloud: cloudStatusSchema.optional(),
});

export const updateActions = ['check', 'backup', 'update', 'cloud-disconnect'] as const;

export type UpdateStatus = z.infer<typeof updateStatusSchema>;
