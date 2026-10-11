// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useDialogFocus } from './useDialogFocus';

function TestApp({ defaultOpen = false }: { defaultOpen?: boolean }) {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useDialogFocus(isOpen, dialogRef, () => setIsOpen(false));

  return (
    <div id="parent-wrapper">
      <div id="background-sibling">
        <button
          id="trigger-btn"
          ref={triggerRef}
          onClick={() => setIsOpen(true)}
        >
          Open Dialog
        </button>
      </div>

      {isOpen && (
        <div ref={dialogRef} role="dialog" tabIndex={-1}>
          <button id="modal-btn-1">First Action</button>
          <input id="modal-input" type="text" />
          <button id="modal-btn-close" onClick={() => setIsOpen(false)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

describe('useDialogFocus hook', () => {
  let rootContainer: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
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
  });

  it('focuses the first focusable element inside dialog upon opening', () => {
    act(() => {
      root.render(<TestApp defaultOpen={true} />);
    });

    const firstBtn = document.getElementById('modal-btn-1');
    expect(document.activeElement).toBe(firstBtn);
  });

  it('marks background siblings as inert when open and restores when closed', () => {
    act(() => {
      root.render(<TestApp defaultOpen={false} />);
    });

    const sibling = document.getElementById('background-sibling') as HTMLElement;
    expect(Boolean((sibling as unknown as { inert?: boolean }).inert)).toBe(false);

    // Open dialog via trigger button click
    const triggerBtn = document.getElementById('trigger-btn') as HTMLButtonElement;
    act(() => {
      triggerBtn.click();
    });

    expect((sibling as unknown as { inert?: boolean }).inert).toBe(true);

    // Close dialog via close button
    const closeBtn = document.getElementById('modal-btn-close') as HTMLButtonElement;
    act(() => {
      closeBtn.click();
    });

    expect(Boolean((sibling as unknown as { inert?: boolean }).inert)).toBe(false);
  });

  it('calls onClose when Escape key is pressed', () => {
    act(() => {
      root.render(<TestApp defaultOpen={true} />);
    });

    expect(document.getElementById('modal-btn-1')).not.toBeNull();

    act(() => {
      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      document.dispatchEvent(escEvent);
    });

    expect(document.getElementById('modal-btn-1')).toBeNull();
  });

  it('traps Tab focus within the dialog', () => {
    act(() => {
      root.render(<TestApp defaultOpen={true} />);
    });

    const firstBtn = document.getElementById('modal-btn-1') as HTMLButtonElement;
    const closeBtn = document.getElementById('modal-btn-close') as HTMLButtonElement;

    // Focus last element
    closeBtn.focus();
    expect(document.activeElement).toBe(closeBtn);

    // Tab from last element wraps to first
    act(() => {
      const tabEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: false, bubbles: true });
      document.dispatchEvent(tabEvent);
    });
    expect(document.activeElement).toBe(firstBtn);

    // Shift+Tab from first element wraps to last
    act(() => {
      const shiftTabEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true });
      document.dispatchEvent(shiftTabEvent);
    });
    expect(document.activeElement).toBe(closeBtn);
  });

  it('restores focus to previously active trigger element when dialog closes', () => {
    act(() => {
      root.render(<TestApp defaultOpen={false} />);
    });

    const triggerBtn = document.getElementById('trigger-btn') as HTMLButtonElement;
    triggerBtn.focus();
    expect(document.activeElement).toBe(triggerBtn);

    // Click trigger to open modal
    act(() => {
      triggerBtn.click();
    });

    const firstBtn = document.getElementById('modal-btn-1');
    expect(document.activeElement).toBe(firstBtn);

    // Close modal via Escape
    act(() => {
      const escEvent = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true });
      document.dispatchEvent(escEvent);
    });

    expect(document.activeElement).toBe(triggerBtn);
  });
});
