import { setTimeout as sleep } from 'node:timers/promises';
import { withNewImage } from './container-spec.ts';
import type { Docker } from './docker.ts';

/** Marks the old container while it is kept for going back. */
export const SUFFIX = '-before-update';

/** Puts a container with a new image in place of the old one, which is kept but stopped. */
export async function replaceContainer(docker: Docker, oldId: string, newImageId: string) {
  const old = await docker.inspect(oldId);
  const name = old.Name.slice(1);
  const spec = withNewImage(old, await docker.image(old.Image), newImageId);
  await docker.stop(old.Id);
  await docker.rename(old.Id, name + SUFFIX);
  await docker.tag(newImageId, old.Config.Image);
  const { Id } = await docker.create(name, spec);
  await docker.start(Id);
  await waitHealthy(docker, Id);
}

/** Removes whatever took the name of the old container and gives it back. Can be repeated. */
export async function takeBack(docker: Docker, { name, oldId }: { name: string; oldId: string }) {
  const successor = await docker.byName(name);
  if (successor && successor.Id !== oldId) await docker.remove(successor.Id);
  if (successor?.Id !== oldId) await docker.rename(oldId, name);
  const old = await docker.inspect(oldId);
  await docker.tag(old.Image, old.Config.Image);
}

export async function waitHealthy(docker: Docker, id: string, timeoutMs = 180_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const { State, RestartCount, Name } = await docker.inspect(id);
    if (State.Health?.Status === 'healthy') return;
    if (RestartCount >= 2) throw new Error(`${Name} keeps crashing`);
    if (State.Health?.Status === 'unhealthy') throw new Error(`${Name} is unhealthy`);
    await sleep(1000);
  }
  throw new Error(`${id} did not become healthy in time`);
}
