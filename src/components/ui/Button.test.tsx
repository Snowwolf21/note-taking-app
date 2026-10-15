// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Button } from './Button';

describe('Button component', () => {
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

  it('renders button with children and default primary variant', () => {
    act(() => {
      root.render(<Button>Click Me</Button>);
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;
    expect(button).not.toBeNull();
    expect(button.textContent).toBe('Click Me');
    expect(button.type).toBe('button');
    expect(button.className).toContain('bg-(--primary)');
  });

  it('applies secondary variant styles', () => {
    act(() => {
      root.render(<Button variant="secondary">Cancel</Button>);
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;
    expect(button.className).toContain('bg-(--bg-card)');
  });

  it('applies danger variant styles', () => {
    act(() => {
      root.render(<Button variant="danger">Delete Note</Button>);
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;
    expect(button.className).toContain('bg-red-600');
  });

  it('applies ghost and size styles', () => {
    act(() => {
      root.render(
        <Button variant="ghost" size="sm">
          Ghost Action
        </Button>,
      );
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;
    expect(button.className).toContain('px-2.5');
    expect(button.className).toContain('text-xs');
  });

  it('shows loading spinner, sets aria-busy, and disables button when isLoading is true', () => {
    const handleClick = vi.fn();

    act(() => {
      root.render(
        <Button isLoading onClick={handleClick}>
          Submit
        </Button>,
      );
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(button.querySelector('svg')).not.toBeNull();

    act(() => {
      button.click();
    });

    expect(handleClick).not.toHaveBeenCalled();
  });

  it('renders left and right icons when not loading', () => {
    act(() => {
      root.render(
        <Button
          leftIcon={<span data-testid="left-icon">←</span>}
          rightIcon={<span data-testid="right-icon">→</span>}
        >
          Navigate
        </Button>,
      );
    });

    expect(rootContainer.querySelector('[data-testid="left-icon"]')).not.toBeNull();
    expect(rootContainer.querySelector('[data-testid="right-icon"]')).not.toBeNull();
  });

  it('triggers onClick callback when clicked', () => {
    const handleClick = vi.fn();

    act(() => {
      root.render(<Button onClick={handleClick}>Press</Button>);
    });

    const button = rootContainer.querySelector('button') as HTMLButtonElement;

    act(() => {
      button.click();
    });

    expect(handleClick).toHaveBeenCalledTimes(1);
  });
});
