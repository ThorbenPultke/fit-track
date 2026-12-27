import type { Mutation, SyncResponse } from '@fit-track/contracts';
import { latestClock, nextClock } from './clock.ts';
import type { SyncState, SyncStorage } from './engine.ts';
import { mergeFields, type VersionedFields } from './merge.ts';

/** In-memory device for sync tests. */
export class MemoryStorage implements SyncStorage {
  readonly rows = new Map<string, VersionedFields & { table: string }>();
  readonly rejected: { id: string; reason: string }[] = [];
  outbox: Mutation[] = [];
  private state: SyncState = { epoch: null, cursor: 0 };
  private clock: string | null = null;
  private readonly node: string;
  private readonly now: () => number;
  private readonly createId: () => string;

  constructor(node: string, now: () => number, createId: () => string) {
    this.node = node;
    this.now = now;
    this.createId = createId;
  }

  write(table: string, rowId: string, fields: Record<string, unknown>): Mutation {
    const clock = nextClock(this.clock, this.now(), this.node);
    this.clock = clock;
    const clocks = Object.fromEntries(Object.keys(fields).map((name) => [name, clock]));
    const mutation = { id: this.createId(), table, rowId, fields, clocks };
    this.merge(mutation);
    this.outbox.push(mutation);
    return mutation;
  }

  async readState() {
    return this.state;
  }

  async readPending(limit: number) {
    return this.outbox.slice(0, limit);
  }

  async commit(sent: Mutation[], response: SyncResponse) {
    const sentIds = new Set(sent.map((mutation) => mutation.id));
    this.outbox = this.outbox.filter((mutation) => !sentIds.has(mutation.id));
    this.rejected.push(...response.rejected);
    for (const change of response.changes) this.merge(change);
    this.state = { epoch: response.epoch, cursor: response.cursor };
  }

  async restart(epoch: string) {
    this.outbox = [...this.rows].map(([rowId, row]) => ({ id: this.createId(), rowId, ...row }));
    this.state = { epoch, cursor: 0 };
  }

  private merge(delta: VersionedFields & { table: string; rowId: string }) {
    const { fields, clocks } = mergeFields(this.rows.get(delta.rowId), delta);
    this.rows.set(delta.rowId, { table: delta.table, fields, clocks });
    this.clock = latestClock(this.clock, ...Object.values(delta.clocks));
  }
}
