'use client';

import React from 'react';

export interface SocialDestination {
  id: string;
  provider: string;
  accountType: string;
  displayName: string;
  needsReauthorization: boolean;
}

export interface SocialPublishResult {
  accountId: string;
  provider: string;
  displayName: string;
  status: string;
  message: string;
}

interface SocialPublishPopoverProps {
  isOpen: boolean;
  position: { left: number; top: number } | null;
  popoverRef: React.RefObject<HTMLDivElement | null>;
  socialDestinations: SocialDestination[];
  selectedDestinationIds: string[];
  onToggleDestination: (id: string) => void;
  onToggleAllDestinations: () => void;
  allEligibleSelected: boolean;
  isDirty: boolean;
  title: string;
  content: string;
  publishingToSocial: boolean;
  onPublish: () => void;
}

export function SocialPublishPopover({
  isOpen,
  position,
  popoverRef,
  socialDestinations,
  selectedDestinationIds,
  onToggleDestination,
  onToggleAllDestinations,
  allEligibleSelected,
  isDirty,
  title,
  content,
  publishingToSocial,
  onPublish,
}: SocialPublishPopoverProps) {
  if (!isOpen) return null;

  const eligibleDestinations = socialDestinations.filter(
    (destination) => !destination.needsReauthorization
  );

  return (
    <div
      ref={popoverRef}
      id="social-destination-picker"
      className="fixed z-60 max-h-[70vh] overflow-y-auto p-3 space-y-3 rounded-xl border border-(--border-color) bg-(--bg-surface) shadow-2xl"
      style={{
        width: 'min(20rem, calc(100vw - 1rem))',
        left: position?.left ?? 8,
        top: position?.top ?? 8,
        visibility: position ? 'visible' : 'hidden',
      }}
      role="dialog"
      aria-label="Choose social destinations"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold text-(--text-main)">Publish destinations</span>
        <button
          type="button"
          onClick={onToggleAllDestinations}
          disabled={!eligibleDestinations.length}
          className="text-xs font-semibold text-(--primary) disabled:opacity-50"
        >
          {allEligibleSelected ? 'Clear all' : 'Select all'}
        </button>
      </div>

      {socialDestinations.length ? (
        <div className="space-y-2">
          {socialDestinations.map((destination) => (
            <label key={destination.id} className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={selectedDestinationIds.includes(destination.id)}
                disabled={destination.needsReauthorization}
                onChange={() => onToggleDestination(destination.id)}
                className="mt-0.5 accent-(--primary)"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-(--text-main)">
                  {destination.displayName}
                </span>
                <span className="text-(--text-muted)">
                  {destination.provider} · {destination.accountType.toLowerCase()}
                  {destination.needsReauthorization ? ' · reconnect in Settings' : ''}
                </span>
              </span>
            </label>
          ))}
        </div>
      ) : (
        <p className="text-xs text-(--text-muted)">
          No connected destinations yet. Connect accounts in Settings.
        </p>
      )}

      {isDirty && (
        <p className="text-xs text-amber-400">Save your edits before publishing the note.</p>
      )}

      <button
        type="button"
        onClick={onPublish}
        disabled={
          !selectedDestinationIds.length ||
          !eligibleDestinations.some((destination) =>
            selectedDestinationIds.includes(destination.id)
          ) ||
          isDirty ||
          !title.trim() ||
          !content.trim() ||
          publishingToSocial
        }
        className="w-full px-3 py-2 rounded-lg text-xs font-bold bg-(--primary) text-(--primary-contrast) disabled:opacity-50"
      >
        {publishingToSocial
          ? 'Publishing…'
          : `Publish to ${selectedDestinationIds.length || ''} selected`}
      </button>
    </div>
  );
}
