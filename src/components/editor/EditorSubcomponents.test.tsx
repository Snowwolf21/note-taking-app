// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  EditorEmptyState,
  DraftRecoveryBanner,
  SocialFeedbackBanner,
  SaveStatus,
} from './index';
import type { LocalDraftBackup } from '@/lib/draft-storage';

describe('Editor Subcomponents', () => {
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

  describe('EditorEmptyState', () => {
    it('creates a note without asking anyone to sign in', () => {
      const onNewNote = vi.fn();
      act(() => root.render(<EditorEmptyState onNewNote={onNewNote} />));
      act(() => rootContainer.querySelector('button')!.click());
      expect(onNewNote).toHaveBeenCalledTimes(1);
    });
  });

  describe('DraftRecoveryBanner', () => {
    const mockBackup: LocalDraftBackup = {
      id: 'backup-1',
      title: 'Unsaved note title',
      content: 'Unsaved note body',
      tags: ['work'],
      updatedAt: 1776000000000,
    };

    it('renders alert with backup timestamp and trigger actions', () => {
      const onRestore = vi.fn();
      const onDiscard = vi.fn();

      act(() => {
        root.render(
          <DraftRecoveryBanner
            backup={mockBackup}
            onRestore={onRestore}
            onDiscard={onDiscard}
          />
        );
      });

      expect(rootContainer.querySelector('[role="alert"]')).not.toBeNull();
      expect(rootContainer.textContent).toContain('Unsaved offline changes found');

      const restoreBtn = Array.from(rootContainer.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Restore'
      );
      const discardBtn = Array.from(rootContainer.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Discard'
      );

      expect(restoreBtn).not.toBeUndefined();
      expect(discardBtn).not.toBeUndefined();

      act(() => {
        restoreBtn?.click();
      });
      expect(onRestore).toHaveBeenCalledTimes(1);

      act(() => {
        discardBtn?.click();
      });
      expect(onDiscard).toHaveBeenCalledTimes(1);
    });
  });

  describe('SocialFeedbackBanner', () => {
    it('renders error banner when error prop is present', () => {
      act(() => {
        root.render(
          <SocialFeedbackBanner
            results={[]}
            error="API rate limit reached on Bluesky"
          />
        );
      });

      const alert = rootContainer.querySelector('[role="alert"]');
      expect(alert).not.toBeNull();
      expect(alert?.textContent).toContain('API rate limit reached on Bluesky');
    });

    it('renders publication results when results array is non-empty', () => {
      act(() => {
        root.render(
          <SocialFeedbackBanner
            results={[
              {
                accountId: 'acc-1',
                provider: 'twitter',
                displayName: 'X Account',
                status: 'PUBLISHED',
                message: 'Post successfully shared',
              },
            ]}
            error={null}
          />
        );
      });

      const status = rootContainer.querySelector('[role="status"]');
      expect(status).not.toBeNull();
      expect(status?.textContent).toContain('X Account');
      expect(status?.textContent).toContain('Post successfully shared');
    });
  });

  describe('SaveStatus', () => {
    it('explains a failed save and offers a retry', () => {
      const onRetry = vi.fn();
      act(() => root.render(<SaveStatus status="error" error="Server unavailable" onRetry={onRetry} />));
      expect(rootContainer.textContent).toContain('Not saved: Server unavailable');
      act(() => rootContainer.querySelector('button')!.click());
      expect(onRetry).toHaveBeenCalledTimes(1);
    });
  });
});
