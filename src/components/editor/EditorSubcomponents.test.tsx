// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  EditorEmptyState,
  DraftRecoveryBanner,
  SocialFeedbackBanner,
  EditorActionFooter,
} from './index';
import type { LocalDraftBackup } from '@/lib/draft-storage';
import type { NoteItem } from '../NoteList';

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
    it('renders empty selection message and create button', () => {
      act(() => {
        root.render(<EditorEmptyState isGuest={false} />);
      });

      expect(rootContainer.textContent).toContain('Select a note to view');
      expect(rootContainer.textContent).toContain('Create New Note');
    });

    it('invokes onOpenAuth when guest clicks create note', () => {
      const handleOpenAuth = vi.fn();
      act(() => {
        root.render(<EditorEmptyState isGuest={true} onOpenAuth={handleOpenAuth} />);
      });

      expect(rootContainer.textContent).toContain('Sign In to Create Note');
      const btn = rootContainer.querySelector('button') as HTMLButtonElement;
      act(() => {
        btn.click();
      });

      expect(handleOpenAuth).toHaveBeenCalledTimes(1);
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

  describe('EditorActionFooter', () => {
    const mockNote: NoteItem = {
      id: 'note-1',
      title: 'Existing Note',
      content: 'Some content',
      tags: [],
      isArchived: false,
      isDraft: false,
      createdAt: '2026-10-10T00:00:00.000Z',
      updatedAt: '2026-10-10T00:00:00.000Z',
    };

    it('disables save button when note is not dirty', () => {
      act(() => {
        root.render(
          <EditorActionFooter
            note={mockNote}
            isNewNoteMode={false}
            isDirty={false}
            saving={false}
            onSaveDraft={vi.fn()}
            onSaveNote={vi.fn()}
          />
        );
      });

      const saveBtn = rootContainer.querySelector('button[aria-label="No changes"]') as HTMLButtonElement;
      expect(saveBtn).not.toBeNull();
      expect(saveBtn.disabled).toBe(true);
    });

    it('enables save and draft buttons when note is dirty and triggers callbacks', () => {
      const handleSaveDraft = vi.fn();
      const handleSaveNote = vi.fn();

      act(() => {
        root.render(
          <EditorActionFooter
            note={mockNote}
            isNewNoteMode={false}
            isDirty={true}
            saving={false}
            onSaveDraft={handleSaveDraft}
            onSaveNote={handleSaveNote}
          />
        );
      });

      const draftBtn = rootContainer.querySelector('button[aria-label="Save as Draft"]') as HTMLButtonElement;
      const saveBtn = rootContainer.querySelector('button[aria-label="Save Note"]') as HTMLButtonElement;

      expect(draftBtn.disabled).toBe(false);
      expect(saveBtn.disabled).toBe(false);

      act(() => {
        draftBtn.click();
      });
      expect(handleSaveDraft).toHaveBeenCalledTimes(1);

      act(() => {
        saveBtn.click();
      });
      expect(handleSaveNote).toHaveBeenCalledTimes(1);
    });
  });
});
