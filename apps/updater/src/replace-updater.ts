// Runs in a short-lived helper container after an update, see Updater.replaceMyself.
import { setTimeout as sleep } from 'node:timers/promises';
import { Docker } from './docker.ts';
import { replaceContainer, takeBack } from './replace.ts';

const [oldId = '', newImage = ''] = process.argv.slice(2);
const docker = new Docker();
const old = await docker.inspect(oldId);
const name = old.Name.slice(1);

// Lets the old updater answer the browser first.
await sleep(5000);
try {
  await replaceContainer(docker, oldId, newImage);
  await docker.remove(oldId);
  await docker.removeImage(old.Image).catch(() => undefined);
} catch (error) {
  console.error(error);
  await takeBack(docker, { name, oldId });
  await docker.start(oldId);
}
