import { createServer, type IncomingMessage } from 'node:http';
import { cloudConnectSchema, type CloudConnect } from '@fit-track/contracts';
import { loadConfig } from './config.ts';
import { connect } from './connect.ts';
import { BusyError } from './updater.ts';

const HOUR = 60 * 60_000;

const updater = await connect();

function inBackground(name: string, work: () => Promise<void>) {
  work().catch((error: unknown) => console.error(`${name} failed:`, error));
}

/** The complete list of what the outside can ask for, besides connecting a cloud service. */
const actions: Record<string, () => Promise<void> | void> = {
  '/check': () => updater.check(),
  '/backup': () => updater.backup('manual'),
  '/cloud-disconnect': () => updater.cloud.disconnect(),
  '/update': () => inBackground('Update', () => updater.update()),
};

/** The only input there is. The schema allows just the fixed forms of these ids. */
async function readConnect(request: IncomingMessage): Promise<CloudConnect | null> {
  let body = '';
  for await (const chunk of request.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 2_000) return null;
  }
  try {
    return cloudConnectSchema.parse(JSON.parse(body));
  } catch {
    return null;
  }
}

const server = createServer(async (request, response) => {
  const answer = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  try {
    const post = request.method === 'POST' ? (request.url ?? '') : '';
    const action = actions[post];
    if (action) await action();
    else if (post === '/cloud-connect') {
      const connection = await readConnect(request);
      if (!connection) return answer(400, {});
      // A refusal by the service is part of the status.
      await updater.cloud.connect(connection).catch(console.error);
    } else if (request.method !== 'GET' || !['/status', '/health'].includes(request.url ?? '')) {
      return answer(404, {});
    }
    answer(200, request.url === '/health' ? {} : await updater.status());
  } catch (error) {
    if (!(error instanceof BusyError)) console.error(error);
    answer(error instanceof BusyError ? 409 : 500, {});
  }
});

server.listen(loadConfig(process.env).PORT);
process.once('SIGTERM', () => process.exit(0));

inBackground('Recovery', async () => {
  await updater.recover();
  await updater.check();
});
setInterval(() => inBackground('Check', () => updater.check()), 6 * HOUR);

const backUp = () =>
  inBackground('Daily backup', async () => {
    await updater.dailyBackup();
    // Also repeats uploads that failed.
    await updater.cloud.upload();
  });
// Gives the other containers time to start.
setTimeout(backUp, 60_000);
setInterval(backUp, HOUR / 2);
