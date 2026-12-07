'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { SocialDestination, SocialPublishResult } from './SocialPublishPopover';

interface Options {
  isGuest: boolean;
  noteId: string | null;
  title: string;
  content: string;
  /** Saves pending edits; false when they could not be saved. */
  flush: () => Promise<boolean>;
  publish: (noteId: string, accountIds: string[]) => Promise<SocialPublishResult[]>;
}

/** Where the destination picker opens: under its button, or above it when there is no room below. */
function placePicker(trigger: HTMLElement, picker: HTMLElement) {
  const triggerRect = trigger.getBoundingClientRect();
  const { width, height } = picker.getBoundingClientRect();
  const margin = 8;
  const left = Math.min(Math.max(margin, triggerRect.right - width), window.innerWidth - width - margin);
  const below = triggerRect.bottom + margin;
  const top = below + height <= window.innerHeight - margin ? below : Math.max(margin, triggerRect.top - height - margin);
  return { left, top };
}

/** The editor's "Publish" picker: connected accounts, which are chosen, and the result of publishing. */
export function useSocialPublishing({ isGuest, noteId, title, content, flush, publish }: Options) {
  const [destinations, setDestinations] = useState<SocialDestination[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPosition, setPickerPosition] = useState<{ left: number; top: number } | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [results, setResults] = useState<SocialPublishResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!pickerOpen) {
      setPickerPosition(null);
      return;
    }
    const updatePosition = () => {
      if (triggerRef.current && pickerRef.current) setPickerPosition(placePicker(triggerRef.current, pickerRef.current));
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [pickerOpen]);

  // Close on a click outside the picker and its button, or on Escape (focus goes back to the button).
  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (target instanceof Node && !pickerRef.current?.contains(target) && !triggerRef.current?.contains(target)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setPickerOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  useEffect(() => {
    if (isGuest || !noteId) {
      setDestinations([]);
      setSelectedIds([]);
      return;
    }
    let cancelled = false;
    fetch('/api/social/accounts')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load connected destinations.');
        if (!cancelled) setDestinations(data.accounts as SocialDestination[]);
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'Could not load connected destinations.');
      });
    return () => { cancelled = true; };
  }, [isGuest, noteId]);

  const handlePublish = async () => {
    if (!noteId || !title.trim() || !content.trim() || !selectedIds.length) return;
    setPublishing(true);
    setResults([]);
    setError(null);
    try {
      // The server posts its stored copy, so it has to be current.
      if (!(await flush())) throw new Error('Your latest changes are not saved yet, so nothing was published.');
      setResults(await publish(noteId, selectedIds));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not publish to selected social destinations.');
    } finally {
      setPublishing(false);
    }
  };

  const eligible = destinations.filter((destination) => !destination.needsReauthorization);
  const allEligibleSelected = eligible.length > 0 && eligible.every((destination) => selectedIds.includes(destination.id));
  const select = (ids: string[]) => {
    setSelectedIds(ids);
    setResults([]);
  };

  return {
    destinations, selectedIds, pickerOpen, pickerPosition, publishing, results, error, triggerRef, pickerRef,
    allEligibleSelected,
    togglePicker: () => setPickerOpen((open) => !open),
    toggleDestination: (id: string) => select(selectedIds.includes(id) ? selectedIds.filter((selected) => selected !== id) : [...selectedIds, id]),
    toggleAll: () => select(allEligibleSelected ? [] : eligible.map((destination) => destination.id)),
    publish: () => void handlePublish(),
  };
}
