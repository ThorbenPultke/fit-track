import { synchronize, type SyncStorage, type SyncTransport } from '@fit-track/sync';
import { ApiError, type ApiProblem } from './api.ts';

export interface SyncStatus {
  running: boolean;
  problem: ApiProblem | null;
}

const POLL_MS = 15_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;

/** Decides when to sync: after changes, when the app comes to the front, and on a timer. */
export class SyncController {
  private status: SyncStatus = { running: false, problem: null };
  private readonly listeners = new Set<() => void>();
  private readonly storage: SyncStorage;
  private readonly transport: SyncTransport;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private requestedAgain = false;
  private failures = 0;
  private started = false;

  constructor(storage: SyncStorage, transport: SyncTransport) {
    this.storage = storage;
    this.transport = transport;
  }

  start() {
    this.started = true;
    window.addEventListener('online', this.requestSync);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.requestSync();
    return () => {
      this.started = false;
      clearTimeout(this.timer);
      window.removeEventListener('online', this.requestSync);
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    };
  }

  readonly requestSync = () => {
    if (!this.started) return;
    if (this.status.running) this.requestedAgain = true;
    else void this.run();
  };

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getStatus = () => this.status;

  private readonly onVisibilityChange = () => {
    if (document.visibilityState === 'visible') this.requestSync();
  };

  private async run() {
    clearTimeout(this.timer);
    this.setStatus({ running: true, problem: this.status.problem });
    let problem: ApiProblem | null = null;
    try {
      do {
        this.requestedAgain = false;
        await synchronize(this.storage, this.transport);
      } while (this.requestedAgain && this.started);
      this.failures = 0;
    } catch (error) {
      problem = error instanceof ApiError ? error.problem : 'server_error';
      if (!(error instanceof ApiError)) console.error('Sync failed', error);
      this.failures += 1;
    }
    this.setStatus({ running: false, problem });
    this.scheduleNext();
  }

  private scheduleNext() {
    if (!this.started) return;
    const retry = Math.min(RETRY_MIN_MS * 2 ** (this.failures - 1), RETRY_MAX_MS);
    this.timer = setTimeout(
      () => {
        if (document.visibilityState === 'visible') this.requestSync();
      },
      this.failures > 0 ? retry : POLL_MS,
    );
  }

  private setStatus(status: SyncStatus) {
    this.status = status;
    for (const listener of this.listeners) listener();
  }
}
