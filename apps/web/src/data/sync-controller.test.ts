import type { SyncStorage, SyncTransport } from '@fit-track/sync';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from './api.ts';
import { SyncController } from './sync-controller.ts';

const response = { epoch: '', cursor: 0, hasMore: false, rejected: [], changes: [] };
const storage: SyncStorage = {
  readState: async () => ({ epoch: null, cursor: 0 }),
  readPending: async () => [],
  commit: async () => undefined,
  restart: async () => undefined,
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const send = vi.fn<SyncTransport['sync']>(async () => ({ kind: 'ok', response }));
  const controller = new SyncController(storage, {
    sync: send,
    ensureProfile: async () => undefined,
  });
  return { send, controller };
}

it('retries by itself until the server is reachable again', async () => {
  const { send, controller } = setup();
  send
    .mockRejectedValueOnce(new ApiError('offline'))
    .mockRejectedValueOnce(new ApiError('offline'));
  const stop = controller.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(controller.getStatus()).toEqual({
    running: false,
    problem: 'offline',
    confirmed: false,
  });

  await vi.advanceTimersByTimeAsync(5_000 + 10_000);
  expect(send).toHaveBeenCalledTimes(3);
  expect(controller.getStatus()).toEqual({ running: false, problem: null, confirmed: true });
  stop();
});

it('syncs once more when something changed during a sync', async () => {
  const { send, controller } = setup();
  const stop = controller.start();
  controller.requestSync();
  controller.requestSync();
  await vi.advanceTimersByTimeAsync(0);
  expect(send).toHaveBeenCalledTimes(2);
  stop();
});

it('does nothing after it was stopped', async () => {
  const { send, controller } = setup();
  controller.start()();
  await vi.advanceTimersByTimeAsync(0);
  send.mockClear();
  controller.requestSync();
  await vi.advanceTimersByTimeAsync(120_000);
  expect(send).not.toHaveBeenCalled();
});
