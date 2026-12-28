import { join } from 'node:path';
import type { UpdateStatus } from '@fit-track/contracts';
import { Backups, type Backup, type BackupKind } from './backups.ts';
import type { Config } from './config.ts';
import { Cloud } from './cloud.ts';
import { googleDrive } from './google-drive.ts';
import { oneDrive } from './onedrive.ts';
import type { Container, Docker } from './docker.ts';
import { findRelease, type Release } from './releases.ts';
import { SUFFIX, replaceContainer, takeBack, waitHealthy } from './replace.ts';
import type { StateFile } from './state.ts';

type Service = 'api' | 'web' | 'db' | 'updater';

export class BusyError extends Error {}

export class Updater {
  readonly backups: Backups;
  readonly cloud: Cloud;
  private readonly docker: Docker;
  private readonly state: StateFile;
  private readonly config: Config;
  private readonly project: string;
  private queue: Promise<void> = Promise.resolve();
  private phase: UpdateStatus['phase'] = null;
  private release: Release | null = null;
  private checkFailed = false;
  private backupFailed = false;

  constructor(docker: Docker, state: StateFile, config: Config, project: string) {
    this.docker = docker;
    this.state = state;
    this.config = config;
    this.project = project;
    this.backups = new Backups(docker, async () => (await this.container('db')).Id);
    this.cloud = new Cloud(
      join(config.STATE_DIRECTORY, 'cloud.json'),
      {
        onedrive: oneDrive({ login: config.ONEDRIVE_LOGIN_URL, graph: config.ONEDRIVE_GRAPH_URL }),
        google: googleDrive({ login: config.GOOGLE_LOGIN_URL, api: config.GOOGLE_API_URL }),
      },
      this.backups,
    );
  }

  async status(): Promise<UpdateStatus> {
    const api = await this.container('api').catch(() => null);
    const [backup] = await this.backups.list().catch((): Backup[] => []);
    const current = api ? versionOf(api) : null;
    const manifest = this.release?.manifest;
    const newer = manifest && manifest.version !== current ? manifest : null;
    let action: UpdateStatus['action'] = 'none';
    if (newer && newer.compose > this.config.FIT_TRACK_COMPOSE) action = 'manual';
    else if (newer && !api?.Config.Image.endsWith(':latest')) action = 'pinned';
    else if (newer) action = 'update';
    return {
      current,
      latest: newer?.version ?? null,
      notes: newer ? (this.release?.notes ?? []) : [],
      action,
      phase: this.phase,
      last: this.state.get().last,
      checkFailed: this.checkFailed,
      backup: backup ? { at: backup.at, bytes: backup.bytes } : null,
      backupFailed: this.backupFailed,
      cloud: this.cloud.status(),
    };
  }

  async check(): Promise<void> {
    try {
      const { RELEASES_URL, IMAGE_PREFIX } = this.config;
      const current = versionOf(await this.container('api'));
      this.release = await findRelease(RELEASES_URL, IMAGE_PREFIX, current);
      this.checkFailed = false;
    } catch (error) {
      console.error('Looking for a release failed:', error);
      this.checkFailed = true;
    }
  }

  async backup(kind: BackupKind): Promise<void> {
    await this.exclusive(async () => {
      this.backupFailed = true;
      console.log('Saved', await this.backups.create(kind));
      this.backupFailed = false;
    });
    void this.cloud.upload();
  }

  /** Makes one backup per day, also when the server was off at night. */
  async dailyBackup(): Promise<void> {
    const today = new Date().toISOString().slice(0, 10);
    const done = (await this.backups.list()).some(
      (backup) => backup.kind === 'daily' && backup.at.startsWith(today),
    );
    if (!done) await this.backup('daily');
  }

  async restore(name: string): Promise<void> {
    await this.exclusive(async () => {
      const api = await this.container('api');
      await this.docker.stop(api.Id);
      try {
        console.log('Saved the current state as', await this.backups.create('restore'));
        await this.backups.restore(name);
      } finally {
        await this.docker.start(api.Id);
      }
      await waitHealthy(this.docker, api.Id);
    });
  }

  /** Installs the latest release. Resolves when it runs or the old version is back. */
  async update(): Promise<void> {
    if (this.phase) throw new BusyError('An update is already running');
    this.phase = 'download';
    await this.exclusive(async () => {
      await this.check();
      const { action } = await this.status();
      const manifest = this.release?.manifest;
      if (action !== 'update' || !manifest) throw new Error('There is nothing to update');
      const { version } = manifest;
      try {
        await this.install(manifest);
      } catch (error) {
        console.error(`Updating to ${version} failed:`, error);
        await this.rollBack();
      }
      this.phase = null;
      if (this.state.get().last?.result === 'updated') await this.replaceMyself(manifest);
    }).finally(() => {
      this.phase = null;
    });
  }

  /** Undoes an update that was cut off, for example by a power failure. */
  async recover(): Promise<void> {
    if (!this.state.get().journal) {
      // The update was finished, but not its cleaning up.
      for (const service of ['api', 'web'] as const) {
        for (const { Id, Names } of await this.docker.find(this.project, service)) {
          if (Names.some(isKept)) await this.cleanUp(await this.docker.inspect(Id));
        }
      }
      return;
    }
    console.log('Found an unfinished update');
    await this.exclusive(() => this.rollBack());
    this.phase = null;
  }

  private async install({ version, images }: Release['manifest']) {
    this.phase = 'download';
    const newImages = {
      api: await this.docker.pull(images.server),
      web: await this.docker.pull(images.web),
    };
    await this.docker.pull(images.updater);

    this.phase = 'backup';
    const old = { api: await this.container('api'), web: await this.container('web') };
    const journal = { version, restore: null as string | null, replaced: [] as never[] };
    this.state.set({ journal });
    // Without the API nothing can change between the backup and the update.
    await this.docker.stop(old.api.Id);
    const restore = await this.backups.create('update');

    this.phase = 'install';
    const replaced: { name: string; oldId: string }[] = [];
    for (const service of ['api', 'web'] as const) {
      replaced.push({ name: old[service].Name.slice(1), oldId: old[service].Id });
      this.state.set({ journal: { version, restore, replaced: [...replaced] } });
      await replaceContainer(this.docker, old[service].Id, newImages[service]);
    }

    // From here on the update counts. Only cleaning up is left.
    this.state.set({
      journal: null,
      last: { version, result: 'updated', at: new Date().toISOString() },
    });
    console.log('Updated to', version);
    await this.cleanUp(old.api);
    await this.cleanUp(old.web);
  }

  private async rollBack() {
    this.phase = 'rollback';
    const { journal } = this.state.get();
    if (!journal) {
      // It failed before anything was changed.
      const version = this.release?.manifest.version ?? '';
      this.finish(version, 'rolled_back');
      return;
    }
    try {
      for (const replaced of journal.replaced.toReversed()) await takeBack(this.docker, replaced);
      if (journal.restore && journal.replaced.length > 0) {
        await this.docker.stop((await this.container('api')).Id);
        await this.backups.restore(journal.restore);
      }
      for (const service of ['api', 'web'] as const) {
        const { Id } = await this.container(service);
        await this.docker.start(Id);
        await waitHealthy(this.docker, Id);
      }
      this.finish(journal.version, 'rolled_back');
      console.log('The previous version is running again');
    } catch (error) {
      // The journal stays, so the next start tries again.
      console.error('Going back to the previous version failed:', error);
      const last = { version: journal.version, result: 'failed', at: now() } as const;
      this.state.set({ last });
    }
  }

  private finish(version: string, result: 'rolled_back') {
    this.state.set({ journal: null, last: { version, result, at: now() } });
  }

  /** A container cannot replace itself, so a short-lived helper does it. */
  private async replaceMyself({ images }: Release['manifest']) {
    try {
      const me = await this.container('updater');
      const newImage = (await this.docker.image(images.updater)).Id;
      if (me.Image === newImage) return;
      const { Id } = await this.docker.create(`${me.Name.slice(1)}-helper`, {
        Image: newImage,
        Cmd: ['node', 'apps/updater/src/replace-updater.ts', me.Id, newImage],
        Healthcheck: { Test: ['NONE'] },
        HostConfig: { AutoRemove: true, NetworkMode: 'none', Binds: me.HostConfig['Binds'] },
      });
      await this.docker.start(Id);
    } catch (error) {
      // The old updater keeps working with the new version.
      console.error('Replacing the updater failed:', error);
    }
  }

  private async cleanUp(old: Container) {
    await this.docker.remove(old.Id).catch((error: unknown) => console.error(error));
    // Fails harmlessly while another container uses the image.
    await this.docker.removeImage(old.Image).catch(() => undefined);
  }

  /** The container with the service's name, not one that is kept for going back. */
  private async container(service: Service): Promise<Container> {
    const found = await this.docker.find(this.project, service);
    const current = found.find(({ Names }) => !Names.some(isKept));
    if (!current) throw new Error(`There is no container for ${service}`);
    return this.docker.inspect(current.Id);
  }

  /** Runs one task after the other, for example an update after a daily backup. */
  private exclusive(work: () => Promise<void>): Promise<void> {
    const task = this.queue.then(work);
    this.queue = task.catch(() => undefined);
    return task;
  }
}

const isKept = (name: string) => name.endsWith(SUFFIX);

const now = () => new Date().toISOString();

function versionOf(container: Container): string {
  const entry = container.Config.Env?.find((variable) => variable.startsWith('APP_VERSION='));
  return entry?.slice('APP_VERSION='.length) ?? 'dev';
}
