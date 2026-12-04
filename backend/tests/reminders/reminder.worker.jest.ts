import { describe, expect, it, jest } from '@jest/globals';
import { initializeReminderRuntime } from '../../src/modules/reminders/worker';
import type {
  ReminderRuntimeQueue,
  ReminderRuntimeWorker,
} from '../../src/modules/reminders/worker';

function createRuntimeMocks(queueError?: Error) {
  const queue = {
    waitUntilReady: jest.fn<ReminderRuntimeQueue['waitUntilReady']>().mockImplementation(() =>
      queueError ? Promise.reject(queueError) : Promise.resolve(),
    ),
    upsertJobScheduler: jest
      .fn<ReminderRuntimeQueue['upsertJobScheduler']>()
      .mockResolvedValue(undefined),
    close: jest.fn<ReminderRuntimeQueue['close']>().mockResolvedValue(),
  } satisfies ReminderRuntimeQueue;
  const worker = {
    waitUntilReady: jest.fn<ReminderRuntimeWorker['waitUntilReady']>().mockResolvedValue(undefined),
    close: jest.fn<ReminderRuntimeWorker['close']>().mockResolvedValue(),
  } satisfies ReminderRuntimeWorker;

  return { queue, worker };
}

describe('reminder worker lifecycle', () => {
  it('starts the worker, registers recurring jobs, and closes cleanly', async () => {
    const { queue, worker } = createRuntimeMocks();

    const runtime = await initializeReminderRuntime(queue, worker);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(4);
    expect(worker.waitUntilReady).toHaveBeenCalled();

    await runtime.close();

    expect(worker.close).toHaveBeenCalledTimes(1);
    expect(queue.close).toHaveBeenCalledTimes(1);
  });

  it('closes resources if Redis readiness fails during startup', async () => {
    const redisError = new Error('Redis unavailable');
    const { queue, worker } = createRuntimeMocks(redisError);

    await expect(initializeReminderRuntime(queue, worker)).rejects.toBe(redisError);
    expect(worker.close).toHaveBeenCalledTimes(1);
    expect(queue.close).toHaveBeenCalledTimes(1);
  });
});
