import { hostname } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from './config.ts';
import { Docker } from './docker.ts';
import { StateFile } from './state.ts';
import { Updater } from './updater.ts';

/** Finds the Compose project this container belongs to. */
export async function connect(): Promise<Updater> {
  const config = loadConfig(process.env);
  const docker = new Docker();
  const { Config: own } = await docker.inspect(hostname());
  const project = own.Labels?.['com.docker.compose.project'];
  if (!project) throw new Error('The updater must be started by Docker Compose');
  const state = new StateFile(join(config.STATE_DIRECTORY, 'state.json'));
  return new Updater(docker, state, config, project);
}
