import {
  SYNC_BATCH_SIZE,
  SYNC_PROTOCOL,
  type Mutation,
  type SyncRequest,
  type SyncResponse,
} from '@fit-track/contracts';

export interface SyncState {
  epoch: string | null;
  cursor: number;
}

/** Local persistence. Each method must be atomic. */
export interface SyncStorage {
  readState(): Promise<SyncState>;
  /** Oldest unsent changes first. */
  readPending(limit: number): Promise<Mutation[]>;
  /** Drops the sent changes, sets rejected ones aside, merges server changes, stores the cursor. */
  commit(sent: Mutation[], response: SyncResponse): Promise<void>;
  /** The server lost data: forget the cursor and queue every local row to be sent again. */
  restart(epoch: string): Promise<void>;
}

export type SyncOutcome =
  { kind: 'ok'; response: SyncResponse } | { kind: 'epoch_changed'; epoch: string };

export interface SyncTransport {
  sync(request: SyncRequest): Promise<SyncOutcome>;
  /** Recreates the profile if a restored server does not know it. */
  ensureProfile(): Promise<void>;
}

const MAX_ROUNDS = 10_000;

/** Exchanges changes until both sides are up to date. */
export async function synchronize(storage: SyncStorage, transport: SyncTransport): Promise<void> {
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const state = await storage.readState();
    const mutations = await storage.readPending(SYNC_BATCH_SIZE);
    const outcome = await transport.sync({ protocol: SYNC_PROTOCOL, ...state, mutations });

    if (outcome.kind === 'epoch_changed') {
      await transport.ensureProfile();
      await storage.restart(outcome.epoch);
      continue;
    }
    await storage.commit(mutations, outcome.response);
    if (!outcome.response.hasMore && mutations.length < SYNC_BATCH_SIZE) return;
  }
  throw new Error('Sync did not finish');
}
