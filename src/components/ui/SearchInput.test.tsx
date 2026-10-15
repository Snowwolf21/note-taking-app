// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SearchInput } from './SearchInput';

function TestSearchApp({
  initialValue = '',
  onNavigateDown,
  onEscape,
}: {
  initialValue?: string;
  onNavigateDown?: () => void;
  onEscape?: () => void;
}) {
  const [query, setQuery] = useState(initialValue);

  return (
    <div>
      <SearchInput
        value={query}
        onChange={setQuery}
        debounceMs={50}
        placeholder="Search notes... (/)"
        aria-label="Search notes"
        onNavigateDown={onNavigateDown}
        onEscape={onEscape}
      />
      <div id="query-mirror">{query}</div>
    </div>
  );
}

describe('SearchInput reusable component', () => {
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

  it('renders input with placeholder and initial value', () => {
    act(() => {
      root.render(<TestSearchApp initialValue="recipes" />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe('recipes');
    expect(input.placeholder).toBe('Search notes... (/)');
  });

  it('debounces onChange updates when user types', async () => {
    act(() => {
      root.render(<TestSearchApp initialValue="" />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;
    const mirror = rootContainer.querySelector('#query-mirror') as HTMLElement;

    act(() => {
      const nativeSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      nativeSetter?.call(input, 'meeting');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    // Immediately before debounce passes, mirror hasn't updated yet
    expect(mirror.textContent).toBe('');

    // Wait for the 50ms debounce
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 80));
    });

    expect(mirror.textContent).toBe('meeting');
  });

  it('calls onNavigateDown when ArrowDown key is pressed', () => {
    const handleDown = vi.fn();

    act(() => {
      root.render(<TestSearchApp onNavigateDown={handleDown} />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    });

    expect(handleDown).toHaveBeenCalledTimes(1);
  });

  it('clears the query when Escape key is pressed with content', async () => {
    const handleEscape = vi.fn();

    act(() => {
      root.render(<TestSearchApp initialValue="project" onEscape={handleEscape} />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;
    const mirror = rootContainer.querySelector('#query-mirror') as HTMLElement;

    expect(input.value).toBe('project');

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(input.value).toBe('');
    expect(mirror.textContent).toBe('');
    expect(handleEscape).not.toHaveBeenCalled(); // First Escape clears content
  });

  it('calls onEscape when Escape key is pressed on an empty input', () => {
    const handleEscape = vi.fn();

    act(() => {
      root.render(<TestSearchApp initialValue="" onEscape={handleEscape} />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;

    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(handleEscape).toHaveBeenCalledTimes(1);
  });

  it('clears input when clicking clear button', () => {
    act(() => {
      root.render(<TestSearchApp initialValue="quick notes" />);
    });

    const clearBtn = rootContainer.querySelector('button[aria-label="Clear search"]') as HTMLButtonElement;
    expect(clearBtn).not.toBeNull();

    act(() => {
      clearBtn.click();
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;
    const mirror = rootContainer.querySelector('#query-mirror') as HTMLElement;

    expect(input.value).toBe('');
    expect(mirror.textContent).toBe('');
  });

  it('focuses input when "/" is pressed on document', () => {
    act(() => {
      root.render(<TestSearchApp initialValue="" />);
    });

    const input = rootContainer.querySelector('input') as HTMLInputElement;

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
    });

    expect(document.activeElement).toBe(input);
  });
});
