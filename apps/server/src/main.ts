import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/database.ts';

const config = loadConfig(process.env);
const database = openDatabase(config);
await database.migrate();

const app = buildApp(
  {
    db: database.db,
    allowedHosts: config.FIT_TRACK_HOSTS,
    version: config.APP_VERSION,
    updaterUrl: config.UPDATER_URL,
    pingDatabase: database.ping,
  },
  { logger: true },
);
app.addHook('onClose', () => database.close());

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => void app.close());
}

await app.listen({ host: config.HOST, port: config.PORT });
