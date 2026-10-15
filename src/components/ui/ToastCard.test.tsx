// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ToastCard } from './ToastCard';
import type { ToastItem } from '@/store/useToastStore';

describe('ToastCard component', () => {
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

  const testToast: ToastItem = {
    id: 'test-1',
    type: 'success',
    message: 'Operation completed successfully!',
    duration: 3000,
  };

  it('renders the toast message and status role', () => {
    const onDismiss = vi.fn();
    act(() => {
      root.render(<ToastCard toast={testToast} onDismiss={onDismiss} />);
    });

    const statusElem = rootContainer.querySelector('[role="status"]');
    expect(statusElem).not.toBeNull();
    expect(rootContainer.textContent).toContain('Operation completed successfully!');
  });

  it('triggers dismissal when clicking the close button', () => {
    const onDismiss = vi.fn();
    act(() => {
      root.render(<ToastCard toast={testToast} onDismiss={onDismiss} />);
    });

    const closeBtn = rootContainer.querySelector('button[aria-label="Dismiss notification"]') as HTMLButtonElement;
    expect(closeBtn).not.toBeNull();

    act(() => {
      closeBtn.click();
    });

    // Advance past exit animation (280ms)
    act(() => {
      vi.advanceTimersByTime(280);
    });

    expect(onDismiss).toHaveBeenCalledWith('test-1');
  });

  it('pauses timer on mouse enter and resumes on mouse leave', () => {
    const onDismiss = vi.fn();
    act(() => {
      root.render(<ToastCard toast={testToast} onDismiss={onDismiss} />);
    });

    const statusElem = rootContainer.querySelector('[role="status"]') as HTMLDivElement;

    // Hover
    act(() => {
      statusElem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    });

    // Fast-forward past normal duration
    act(() => {
      vi.advanceTimersByTime(4000);
    });

    expect(onDismiss).not.toHaveBeenCalled();

    // Mouse leave
    act(() => {
      statusElem.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
    });

    act(() => {
      vi.advanceTimersByTime(3500);
    });

    expect(onDismiss).toHaveBeenCalledWith('test-1');
  });

  it('renders and invokes interactive action button when provided', () => {
    const onDismiss = vi.fn();
    const handleAction = vi.fn();
    const actionToast: ToastItem = {
      ...testToast,
      action: {
        label: 'Undo',
        onClick: handleAction,
      },
    };

    act(() => {
      root.render(<ToastCard toast={actionToast} onDismiss={onDismiss} />);
    });

    const actionBtn = Array.from(rootContainer.querySelectorAll('button')).find(
      (btn) => btn.textContent === 'Undo'
    );
    expect(actionBtn).not.toBeUndefined();

    act(() => {
      actionBtn?.click();
    });

    expect(handleAction).toHaveBeenCalledTimes(1);

    // After exit animation duration (280ms)
    act(() => {
      vi.advanceTimersByTime(280);
    });

    expect(onDismiss).toHaveBeenCalledWith('test-1');
  });
});
