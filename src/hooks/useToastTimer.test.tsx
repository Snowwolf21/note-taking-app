// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useToastTimer } from './useToastTimer';

interface HookContainerProps {
  duration?: number;
  onDismiss: () => void;
  exitAnimationDurationMs?: number;
  onHookState: (state: ReturnType<typeof useToastTimer>) => void;
}

function HookContainer({ duration, onDismiss, exitAnimationDurationMs, onHookState }: HookContainerProps) {
  const hookResult = useToastTimer({ duration, onDismiss, exitAnimationDurationMs });
  onHookState(hookResult);
  return null;
}

describe('useToastTimer', () => {
  let rootContainer: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    rootContainer = document.createElement('div');
    document.body.appendChild(rootContainer);
    root = createRoot(rootContainer);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    rootContainer.remove();
    vi.restoreAllMocks();
  });

  it('initializes with full progress and active state', () => {
    let currentHookState!: ReturnType<typeof useToastTimer>;
    const onDismiss = vi.fn();

    act(() => {
      root.render(
        <HookContainer
          duration={3000}
          onDismiss={onDismiss}
          onHookState={(s) => {
            currentHookState = s;
          }}
        />
      );
    });

    expect(currentHookState.isExiting).toBe(false);
    expect(currentHookState.isPaused).toBe(false);
    expect(currentHookState.progress).toBe(100);
  });

  it('updates progress over time and calls onDismiss after duration + exit animation', () => {
    let currentHookState!: ReturnType<typeof useToastTimer>;
    const onDismiss = vi.fn();

    act(() => {
      root.render(
        <HookContainer
          duration={1000}
          onDismiss={onDismiss}
          exitAnimationDurationMs={200}
          onHookState={(s) => {
            currentHookState = s;
          }}
        />
      );
    });

    // Advance 500ms -> progress should decrease
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(currentHookState.progress).toBeLessThan(100);
    expect(currentHookState.progress).toBeGreaterThan(0);
    expect(onDismiss).not.toHaveBeenCalled();

    // Advance remaining duration (500ms) -> triggers exit
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(currentHookState.isExiting).toBe(true);
    expect(onDismiss).not.toHaveBeenCalled();

    // Advance past exit animation (200ms) -> calls onDismiss
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('pauses countdown on pause and resumes on resume', () => {
    let currentHookState!: ReturnType<typeof useToastTimer>;
    const onDismiss = vi.fn();

    act(() => {
      root.render(
        <HookContainer
          duration={1000}
          onDismiss={onDismiss}
          exitAnimationDurationMs={100}
          onHookState={(s) => {
            currentHookState = s;
          }}
        />
      );
    });

    act(() => {
      vi.advanceTimersByTime(400);
    });
    act(() => {
      currentHookState.pause();
    });

    expect(currentHookState.isPaused).toBe(true);
    const progressAtPause = currentHookState.progress;

    // Advance while paused
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(currentHookState.progress).toBe(progressAtPause);
    expect(currentHookState.isExiting).toBe(false);
    expect(onDismiss).not.toHaveBeenCalled();

    // Resume
    act(() => {
      currentHookState.resume();
    });
    expect(currentHookState.isPaused).toBe(false);

    // Complete remaining time (~600ms)
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(currentHookState.isExiting).toBe(true);

    // Advance past exit animation (~100ms)
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('allows manual triggerExit immediately', () => {
    let currentHookState!: ReturnType<typeof useToastTimer>;
    const onDismiss = vi.fn();

    act(() => {
      root.render(
        <HookContainer
          duration={5000}
          onDismiss={onDismiss}
          exitAnimationDurationMs={150}
          onHookState={(s) => {
            currentHookState = s;
          }}
        />
      );
    });

    act(() => {
      currentHookState.triggerExit();
    });

    expect(currentHookState.isExiting).toBe(true);
    expect(onDismiss).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
