import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { UpdateStatus } from '@fit-track/contracts';

/** What has to be undone if an update does not finish. */
export interface Journal {
  version: string;
  /** Set once the new API may have changed the database. */
  restore: string | null;
  replaced: { name: string; oldId: string }[];
}

export interface State {
  journal: Journal | null;
  last: UpdateStatus['last'];
}

/** Small state that survives a crash or a power cut in the middle of an update. */
export class StateFile {
  private readonly path: string;
  private state: State = { journal: null, last: null };

  constructor(path: string) {
    this.path = path;
    try {
      this.state = JSON.parse(readFileSync(path, 'utf8')) as State;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  get(): State {
    return this.state;
  }

  set(change: Partial<State>) {
    this.state = { ...this.state, ...change };
    writeFileSync(`${this.path}.new`, JSON.stringify(this.state), { flush: true });
    renameSync(`${this.path}.new`, this.path);
  }
}
