export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error';

interface AutosaverOptions<T> {
  save: (value: T) => Promise<void>;
  onStatus?: (status: SaveStatus, error?: unknown) => void;
  delayMs?: number;
}

export interface Autosaver<T> {
  schedule: (value: T) => void;
  /** Saves anything outstanding now. Resolves to false if it could not be saved. */
  flush: () => Promise<boolean>;
  hasPending: () => boolean;
}

/**
 * Debounced saving with at most one request in flight, so an older save can never overwrite a newer
 * one and a new note is never created twice. A failed value stays pending until it is saved or replaced.
 */
export function createAutosaver<T>({ save, onStatus, delayMs = 800 }: AutosaverOptions<T>): Autosaver<T> {
  let pending: { value: T } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<boolean> | null = null;

  const run = async (): Promise<boolean> => {
    while (pending) {
      const current: { value: T } = pending;
      pending = null;
      onStatus?.('saving');
      try {
        await save(current.value);
      } catch (error) {
        pending ??= current;
        onStatus?.('error', error);
        return false;
      }
    }
    onStatus?.('saved');
    return true;
  };

  const flush = (): Promise<boolean> => {
    clearTimeout(timer);
    if (running) return running;
    if (!pending) return Promise.resolve(true);
    running = run().finally(() => {
      running = null;
    });
    return running;
  };

  return {
    schedule(value) {
      pending = { value };
      onStatus?.('pending');
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },
    flush,
    hasPending: () => pending !== null,
  };
}
