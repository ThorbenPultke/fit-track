import { createServer } from 'node:http';
import { loadConfig } from './config.ts';
import { connect } from './connect.ts';
import { BusyError } from './updater.ts';

const HOUR = 60 * 60_000;

const updater = await connect();

function inBackground(name: string, work: () => Promise<void>) {
  work().catch((error: unknown) => console.error(`${name} failed:`, error));
}

/** The complete list of what the outside can ask for, besides connecting OneDrive. */
const actions: Record<string, () => Promise<void> | void> = {
  '/check': () => updater.check(),
  '/backup': () => updater.backup('manual'),
  '/cloud-disconnect': () => updater.oneDrive.disconnect(),
  '/update': () => inBackground('Update', () => updater.update()),
};

/** The only input there is: the id of an app at Microsoft, which has a fixed form. */
const CONNECT = /^\/cloud-connect\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/;

const server = createServer(async (request, response) => {
  const answer = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  try {
    const post = request.method === 'POST' ? (request.url ?? '') : '';
    const [, clientId] = CONNECT.exec(post) ?? [];
    const action = actions[post];
    if (action) await action();
    // A refusal by Microsoft is part of the status.
    else if (clientId) await updater.oneDrive.connect(clientId).catch(console.error);
    else if (request.method !== 'GET' || !['/status', '/health'].includes(request.url ?? '')) {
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
    await updater.oneDrive.upload();
  });
// Gives the other containers time to start.
setTimeout(backUp, 60_000);
setInterval(backUp, HOUR / 2);
