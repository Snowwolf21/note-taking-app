import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAutosaver } from './autosave';

describe('createAutosaver', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('saves only the latest value after typing pauses', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const saver = createAutosaver<string>({ save });
    saver.schedule('a');
    saver.schedule('ab');
    await vi.advanceTimersByTimeAsync(800);
    expect(save.mock.calls).toEqual([['ab']]);
  });

  it('never runs two saves at once and saves edits made meanwhile', async () => {
    const finish: Array<() => void> = [];
    const save = vi.fn(() => new Promise<void>((resolve) => { finish.push(resolve); }));
    const saver = createAutosaver<string>({ save });
    saver.schedule('first');
    const flushed = saver.flush();
    saver.schedule('second');
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    finish[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(save).toHaveBeenLastCalledWith('second');
    finish[1]();
    expect(await flushed).toBe(true);
  });

  it('keeps a failed value and saves it on the next flush', async () => {
    const save = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    const onStatus = vi.fn();
    const saver = createAutosaver<string>({ save, onStatus });
    saver.schedule('keep me');
    expect(await saver.flush()).toBe(false);
    expect(saver.hasPending()).toBe(true);
    expect(onStatus).toHaveBeenLastCalledWith('error', expect.any(Error));
    expect(await saver.flush()).toBe(true);
    expect(save).toHaveBeenLastCalledWith('keep me');
  });
});
