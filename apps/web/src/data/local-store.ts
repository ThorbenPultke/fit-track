import {
  isSyncTable,
  type Mutation,
  type RowDelta,
  type SyncFields,
  type SyncResponse,
  type SyncTableName,
} from '@fit-track/contracts';
import {
  latestClock,
  mergeFields,
  nextClock,
  type SyncState,
  type SyncStorage,
} from '@fit-track/sync';
import Dexie, { type Table } from 'dexie';

export interface LocalRow<T extends SyncTableName = SyncTableName> {
  id: string;
  fields: SyncFields<T>;
  clocks: Record<string, string>;
}

interface OutboxEntry extends Mutation {
  seq?: number;
}

export interface RejectedChange extends Mutation {
  reason: string;
}

interface Meta extends SyncState {
  key: 'meta';
  node: string;
  clock: string | null;
  lastSyncedAt: number | null;
}

class ProfileDatabase extends Dexie {
  declare workouts: Table<LocalRow<'workouts'>, string>;
  declare outbox: Table<OutboxEntry, number>;
  declare rejected: Table<RejectedChange, string>;
  declare meta: Table<Meta, string>;

  constructor(profileId: string) {
    super(`fit-track-${profileId}`);
    this.version(1).stores({
      workouts: 'id, fields.startedAt',
      outbox: '++seq, id',
      rejected: 'id',
      meta: 'key',
    });
  }
}

function randomNode(): string {
  return crypto.randomUUID().slice(0, 8);
}

/** All data of one profile on this device. The UI reads and writes only here. */
export class LocalStore implements SyncStorage {
  readonly db: ProfileDatabase;
  /** Called after every local change. */
  onChange: () => void = () => undefined;

  constructor(profileId: string) {
    this.db = new ProfileDatabase(profileId);
  }

  async create<T extends SyncTableName>(table: T, fields: SyncFields<T>): Promise<string> {
    const id = crypto.randomUUID();
    await this.write(table, id, fields);
    return id;
  }

  async update<T extends SyncTableName>(table: T, id: string, fields: Partial<SyncFields<T>>) {
    await this.write(table, id, fields);
  }

  private async write(table: SyncTableName, rowId: string, fields: Record<string, unknown>) {
    await this.transaction(async (meta) => {
      const clock = nextClock(meta.clock, Date.now(), meta.node);
      const clocks = Object.fromEntries(Object.keys(fields).map((name) => [name, clock]));
      const mutation = { id: crypto.randomUUID(), table, rowId, fields, clocks };
      await this.merge(mutation);
      await this.db.outbox.add(mutation);
      return { ...meta, clock };
    });
    this.onChange();
  }

  async readState(): Promise<SyncState> {
    const meta = await this.db.meta.get('meta');
    return { epoch: meta?.epoch ?? null, cursor: meta?.cursor ?? 0 };
  }

  async readPending(limit: number): Promise<Mutation[]> {
    return this.db.outbox.orderBy('seq').limit(limit).toArray();
  }

  async commit(sent: Mutation[], response: SyncResponse) {
    const reasons = new Map(response.rejected.map(({ id, reason }) => [id, reason]));
    await this.transaction(async (meta) => {
      await this.db.outbox
        .where('id')
        .anyOf(sent.map(({ id }) => id))
        .delete();
      for (const { id, table, rowId, fields, clocks } of sent) {
        const reason = reasons.get(id);
        if (reason) await this.db.rejected.put({ id, table, rowId, fields, clocks, reason });
      }
      let clock = meta.clock;
      for (const change of response.changes) {
        await this.merge(change);
        clock = latestClock(clock, ...Object.values(change.clocks));
      }
      const { epoch, cursor } = response;
      return { ...meta, epoch, cursor, clock, lastSyncedAt: Date.now() };
    });
  }

  async restart(epoch: string) {
    await this.transaction(async (meta) => {
      await this.db.outbox.clear();
      for (const table of this.syncedTables()) {
        await table.each(({ id: rowId, fields, clocks }) => {
          void this.db.outbox.add({
            id: crypto.randomUUID(),
            table: table.name,
            rowId,
            fields,
            clocks,
          });
        });
      }
      return { ...meta, epoch, cursor: 0 };
    });
  }

  private syncedTables(): Table<LocalRow, string>[] {
    return this.db.tables.filter((table) => isSyncTable(table.name));
  }

  private async merge(delta: RowDelta) {
    // A newer server may already know tables that this version does not.
    if (!isSyncTable(delta.table)) return;
    const table = this.db.table<LocalRow, string>(delta.table);
    const { fields, clocks, changed } = mergeFields(await table.get(delta.rowId), delta);
    if (changed) await table.put({ id: delta.rowId, fields: fields as LocalRow['fields'], clocks });
  }

  /** Runs `work` atomically, across browser tabs too, and stores the metadata it returns. */
  private async transaction(work: (meta: Meta) => Promise<Meta>) {
    const { db } = this;
    await db.transaction('rw', db.tables, async () => {
      const meta = (await db.meta.get('meta')) ?? {
        key: 'meta',
        node: randomNode(),
        clock: null,
        epoch: null,
        cursor: 0,
        lastSyncedAt: null,
      };
      await db.meta.put(await work(meta));
    });
  }
}
