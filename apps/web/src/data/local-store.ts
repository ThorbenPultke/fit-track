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
import Dexie, { type Table, type Transaction } from 'dexie';

export interface LocalRow<T extends SyncTableName = SyncTableName> {
  id: string;
  fields: SyncFields<T>;
  clocks: Record<string, string>;
}

/** New values for some fields of one row. */
export interface Change {
  table: SyncTableName;
  rowId: string;
  fields: Record<string, unknown>;
}

export function change<T extends SyncTableName>(
  table: T,
  rowId: string,
  fields: Partial<SyncFields<T>>,
): Change {
  return { table, rowId, fields };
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
  declare categories: Table<LocalRow<'categories'>, string>;
  declare exercises: Table<LocalRow<'exercises'>, string>;
  declare workouts: Table<LocalRow<'workouts'>, string>;
  declare workoutExercises: Table<LocalRow<'workoutExercises'>, string>;
  declare sets: Table<LocalRow<'sets'>, string>;
  declare plans: Table<LocalRow<'plans'>, string>;
  declare planExercises: Table<LocalRow<'planExercises'>, string>;
  declare suggestions: Table<LocalRow<'suggestions'>, string>;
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
    // Older versions skip changes in tables they do not know, so an update that adds tables
    // fetches everything once more.
    const fetchAgain = (tx: Transaction) =>
      tx.table<Meta>('meta').toCollection().modify({ cursor: 0 });
    this.version(2)
      .stores({
        categories: 'id',
        exercises: 'id',
        workoutExercises: 'id, fields.workoutId, fields.exerciseId',
        sets: 'id, fields.workoutExerciseId',
      })
      .upgrade(fetchAgain);
    this.version(3).stores({ plans: 'id', planExercises: 'id, fields.planId' }).upgrade(fetchAgain);
    this.version(4).stores({ suggestions: 'id, fields.status' }).upgrade(fetchAgain);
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
    await this.write([{ table, rowId: id, fields }]);
    return id;
  }

  async update<T extends SyncTableName>(table: T, id: string, fields: Partial<SyncFields<T>>) {
    await this.write([{ table, rowId: id, fields }]);
  }

  /** Saves all changes or none. Each row may appear only once. */
  async write(changes: Change[]) {
    if (changes.length === 0) return;
    await this.transaction(async (meta) => {
      const clock = nextClock(meta.clock, Date.now(), meta.node);
      await this.record(changes, clock);
      return { ...meta, clock };
    });
    this.onChange();
  }

  /**
   * Adds the starter catalogue to a profile that never had an exercise. The given clock is older
   * than any real edit, so devices that do this at the same time cannot overwrite anything.
   */
  async seed(changes: Change[], clock: string) {
    await this.transaction(async (meta) => {
      if ((await this.db.exercises.count()) === 0) await this.record(changes, clock);
      return meta;
    });
    this.onChange();
  }

  /** Adds rows that this device does not have, with a clock that every real change beats. */
  async addMissing(changes: Change[], clock: string) {
    await this.transaction(async (meta) => {
      const missing: Change[] = [];
      for (const added of changes) {
        if (!(await this.db.table(added.table).get(added.rowId))) missing.push(added);
      }
      if (missing.length > 0) await this.record(missing, clock);
      return meta;
    });
    this.onChange();
  }

  private async record(changes: Change[], clock: string) {
    const mutations = changes.map(({ table, rowId, fields }) => ({
      id: crypto.randomUUID(),
      table,
      rowId,
      fields,
      clocks: Object.fromEntries(Object.keys(fields).map((name) => [name, clock])),
    }));
    await this.merge(mutations);
    await this.db.outbox.bulkAdd(mutations);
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
      await this.merge(response.changes);
      const clock = response.changes.reduce(
        (latest, { clocks }) => latestClock(latest, ...Object.values(clocks)),
        meta.clock,
      );
      const { epoch, cursor } = response;
      return { ...meta, epoch, cursor, clock, lastSyncedAt: Date.now() };
    });
  }

  async restart(epoch: string) {
    await this.transaction(async (meta) => {
      await this.db.outbox.clear();
      for (const table of this.syncedTables()) {
        const rows = await table.toArray();
        await this.db.outbox.bulkAdd(
          rows.map(({ id: rowId, fields, clocks }) => ({
            id: crypto.randomUUID(),
            table: table.name,
            rowId,
            fields,
            clocks,
          })),
        );
      }
      return { ...meta, epoch, cursor: 0 };
    });
  }

  private syncedTables(): Table<LocalRow, string>[] {
    return this.db.tables.filter((table) => isSyncTable(table.name));
  }

  /** Works table by table, because single reads and writes are slow for thousands of rows. */
  private async merge(deltas: RowDelta[]) {
    // A newer server may already know tables that this version does not.
    const known = deltas.filter((delta) => isSyncTable(delta.table));
    for (const [name, group] of Map.groupBy(known, (delta) => delta.table)) {
      const table = this.db.table<LocalRow, string>(name);
      const ids = [...new Set(group.map((delta) => delta.rowId))];
      const stored = await table.bulkGet(ids);
      const rows = new Map(stored.flatMap((row) => (row ? [[row.id, row]] : [])));
      const changedIds = new Set<string>();
      for (const delta of group) {
        const { fields, clocks, changed } = mergeFields(rows.get(delta.rowId), delta);
        if (!changed) continue;
        rows.set(delta.rowId, { id: delta.rowId, fields: fields as LocalRow['fields'], clocks });
        changedIds.add(delta.rowId);
      }
      await table.bulkPut([...rows.values()].filter((row) => changedIds.has(row.id)));
    }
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
