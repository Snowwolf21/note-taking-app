import { describe, it, expect, beforeEach } from 'vitest';
import { useAppStore } from './useAppStore';

describe('useAppStore - Zen Mode state & actions', () => {
  beforeEach(() => {
    useAppStore.setState({ isZenMode: false });
  });

  it('initializes with isZenMode false', () => {
    expect(useAppStore.getState().isZenMode).toBe(false);
  });

  it('toggles Zen Mode correctly', () => {
    const { toggleZenMode } = useAppStore.getState();
    toggleZenMode();
    expect(useAppStore.getState().isZenMode).toBe(true);

    toggleZenMode();
    expect(useAppStore.getState().isZenMode).toBe(false);
  });

  it('sets Zen Mode explicitly', () => {
    const { setZenMode } = useAppStore.getState();
    setZenMode(true);
    expect(useAppStore.getState().isZenMode).toBe(true);

    setZenMode(false);
    expect(useAppStore.getState().isZenMode).toBe(false);
  });
});
