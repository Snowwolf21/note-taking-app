// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import RouteError from './error';
import NotFound from './not-found';

describe('Error Pages', () => {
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
    vi.restoreAllMocks();
  });

  describe('RouteError (error.tsx)', () => {
    it('renders clean minimalist error message and reassurance copy', () => {
      const reset = vi.fn();
      const testError = new Error('Test crash');

      act(() => {
        root.render(<RouteError error={testError} reset={reset} />);
      });

      expect(rootContainer.textContent).toContain('Something interrupted Inkwell');
      expect(rootContainer.textContent).toContain('Your saved notes and offline drafts remain safe.');
      expect(rootContainer.querySelector('[role="alert"]')).not.toBeNull();
    });

    it('invokes reset callback when Try Again button is clicked', () => {
      const reset = vi.fn();
      const testError = new Error('Chunk load failure');

      act(() => {
        root.render(<RouteError error={testError} reset={reset} />);
      });

      const tryAgainBtn = Array.from(rootContainer.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Try Again')
      );
      expect(tryAgainBtn).not.toBeUndefined();

      act(() => {
        tryAgainBtn?.click();
      });

      expect(reset).toHaveBeenCalledTimes(1);
    });

    it('provides a return link to /notes', () => {
      const reset = vi.fn();
      const testError = new Error('Segment error');

      act(() => {
        root.render(<RouteError error={testError} reset={reset} />);
      });

      const returnLink = rootContainer.querySelector('a[href="/notes"]');
      expect(returnLink).not.toBeNull();
      expect(returnLink?.textContent).toContain('Return to Notes');
    });
  });

  describe('NotFound (not-found.tsx)', () => {
    it('renders clean 404 page with return link', () => {
      act(() => {
        root.render(<NotFound />);
      });

      expect(rootContainer.textContent).toContain('Page not found');
      expect(rootContainer.textContent).toContain('Return to Notes');
      const returnLink = rootContainer.querySelector('a[href="/notes"]');
      expect(returnLink).not.toBeNull();
    });
  });
});
