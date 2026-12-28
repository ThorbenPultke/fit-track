import { z } from 'zod';

const configSchema = z.object({
  RELEASES_URL: z
    .url()
    .default('https://api.github.com/repos/ThorbenPultke/fit-track/releases?per_page=30'),
  /** Only images whose name starts with this are installed. */
  IMAGE_PREFIX: z.string().default('ghcr.io/thorbenpultke/fit-track'),
  /** Version of the Compose file, see deploy/compose.yml. */
  FIT_TRACK_COMPOSE: z.coerce.number().int().default(1),
  STATE_DIRECTORY: z.string().default('/state'),
  ONEDRIVE_LOGIN_URL: z.url().default('https://login.microsoftonline.com/consumers/oauth2/v2.0'),
  ONEDRIVE_GRAPH_URL: z.url().default('https://graph.microsoft.com/v1.0'),
  GOOGLE_LOGIN_URL: z.url().default('https://oauth2.googleapis.com'),
  GOOGLE_API_URL: z.url().default('https://www.googleapis.com'),
  PORT: z.coerce.number().int().default(3001),
});

export type Config = z.infer<typeof configSchema>;

export const loadConfig = (env: NodeJS.ProcessEnv): Config => configSchema.parse(env);
