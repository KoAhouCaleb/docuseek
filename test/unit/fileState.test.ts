import { describe, expect, it, vi } from 'vitest';
import { FileSyncState } from '../../src/pipeline/fileState';

/** A controllable fake pipeline: resolves only when the test calls `resolveNext()`. */
function makeControllableRunner() {
  let resolvers: Array<() => void> = [];
  let callCount = 0;
  const runPipeline = vi.fn(() => {
    callCount += 1;
    return new Promise<void>((resolve) => {
      resolvers.push(resolve);
    });
  });
  return {
    runPipeline,
    getCallCount: () => callCount,
    resolveNext: () => {
      const resolve = resolvers.shift();
      if (!resolve) throw new Error('No pending run to resolve');
      resolve();
    },
    pendingCount: () => resolvers.length,
  };
}

describe('FileSyncState', () => {
  it('runs the pipeline once after the debounce interval settles', async () => {
    vi.useFakeTimers();
    const { runPipeline } = makeControllableRunner();
    const state = new FileSyncState(100, runPipeline);

    state.onChange();
    expect(runPipeline).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(100);
    expect(runPipeline).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('restarts the debounce timer on rapid successive changes instead of running multiple times', async () => {
    vi.useFakeTimers();
    const { runPipeline } = makeControllableRunner();
    const state = new FileSyncState(100, runPipeline);

    state.onChange();
    await vi.advanceTimersByTimeAsync(50);
    state.onChange(); // restarts the timer
    await vi.advanceTimersByTimeAsync(50);
    expect(runPipeline).not.toHaveBeenCalled(); // only 50ms since the restart

    await vi.advanceTimersByTimeAsync(50);
    expect(runPipeline).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('never invokes runPipeline twice concurrently: a change during a run sets dirty instead of starting a second run', async () => {
    vi.useFakeTimers();
    const runner = makeControllableRunner();
    const state = new FileSyncState(10, runner.runPipeline);

    state.onChange();
    await vi.advanceTimersByTimeAsync(10);
    expect(runner.getCallCount()).toBe(1);
    expect(state.getStatus().phase).toBe('running');

    // A change arrives while the first run is still in flight.
    state.onChange();
    expect(runner.getCallCount()).toBe(1); // must NOT have started a second run
    expect(state.getStatus().dirty).toBe(true);

    // Completing the first run must immediately trigger exactly one more run (no debounce wait).
    runner.resolveNext();
    await vi.advanceTimersByTimeAsync(0);
    expect(runner.getCallCount()).toBe(2);
    expect(state.getStatus().phase).toBe('running');
    expect(state.getStatus().dirty).toBe(false);

    runner.resolveNext();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.getStatus().phase).toBe('idle');
    expect(runner.getCallCount()).toBe(2); // no further runs since nothing else changed
    vi.useRealTimers();
  });

  it('guarantees eventual consistency: many changes during a run still yield exactly one follow-up run', async () => {
    vi.useFakeTimers();
    const runner = makeControllableRunner();
    const state = new FileSyncState(10, runner.runPipeline);

    state.onChange();
    await vi.advanceTimersByTimeAsync(10);
    expect(runner.getCallCount()).toBe(1);

    for (let i = 0; i < 10; i += 1) state.onChange();
    expect(runner.getCallCount()).toBe(1);

    runner.resolveNext();
    await vi.advanceTimersByTimeAsync(0);
    expect(runner.getCallCount()).toBe(2);

    runner.resolveNext();
    await vi.advanceTimersByTimeAsync(0);
    expect(state.getStatus().phase).toBe('idle');
    expect(runner.getCallCount()).toBe(2);
    vi.useRealTimers();
  });

  it('records lastError on pipeline failure but still returns to idle', async () => {
    vi.useFakeTimers();
    const runPipeline = vi.fn().mockRejectedValueOnce(new Error('boom'));
    const state = new FileSyncState(10, runPipeline);

    state.onChange();
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);

    expect(state.getStatus().phase).toBe('idle');
    expect(state.getStatus().lastError?.message).toBe('boom');
    vi.useRealTimers();
  });

  it('runNow skips the debounce wait', async () => {
    const { runPipeline } = makeControllableRunner();
    const state = new FileSyncState(10_000, runPipeline);
    state.runNow();
    expect(runPipeline).toHaveBeenCalledTimes(1);
  });
});
