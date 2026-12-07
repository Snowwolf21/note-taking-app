'use client';

import { useRef } from 'react';
import { Plus, PenTool } from 'lucide-react';
import type { NotesView } from '@/lib/note-url';
import { Button } from '@/components/ui/Button';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import type { AuthModalView, AuthUser } from '@/store/useAppStore';
import { AccountMenu } from './navigation/AccountMenu';
import { SidebarNav, type NoteCounts } from './navigation/SidebarNav';

interface SidebarProps {
  activeView: NotesView;
  onSelectView: (view: NotesView) => void;
  tags: string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  searchQuery: string;
  onNewNote: () => void;
  onOpenSettings: () => void;
  user: AuthUser | null;
  onOpenAuth: (view?: AuthModalView) => void;
  onLogout: () => void;
  logoutError: string | null;
  onExitGuest: () => void;
  noteCounts: NoteCounts;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

/** The left column: brand, Create Note, views and tags, and the account menu. A dialog on small screens. */
export function Sidebar({
  activeView, onSelectView, tags, activeTag, onSelectTag, searchQuery, onNewNote, onOpenSettings,
  user, onOpenAuth, onLogout, logoutError, onExitGuest, noteCounts, mobileOpen, onCloseMobile,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null);
  useDialogFocus(mobileOpen, sidebarRef, onCloseMobile, { inertBackground: false });

  return (
    <>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden" onClick={onCloseMobile} aria-hidden="true" />
      )}

      <aside
        ref={sidebarRef}
        className={`fixed lg:static top-0 left-0 bottom-0 z-40 w-64 bg-(--bg-surface) border-r border-(--border-color) flex flex-col justify-between p-4 transition-transform duration-200 ease-in-out shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        aria-label="Main Navigation Sidebar"
        role={mobileOpen ? 'dialog' : undefined}
        aria-modal={mobileOpen ? 'true' : undefined}
        tabIndex={mobileOpen ? -1 : undefined}
      >
        <div className="space-y-6 overflow-y-auto">
          <div className="flex items-center justify-between px-2 pt-2">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-(--primary) text-(--primary-contrast) rounded-xl shadow-md">
                <PenTool className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-(--text-main)">Inkwell</h1>
                <p className="text-[10px] text-(--text-muted) font-medium">Smart Notes Workspace</p>
              </div>
            </div>
          </div>

          <Button
            size="lg"
            fullWidth
            data-opens-editor
            onClick={() => { onNewNote(); onCloseMobile(); }}
            className="text-sm"
            aria-label="Create New Note (Keyboard shortcut Command N)"
            leftIcon={<Plus className="h-5 w-5" aria-hidden="true" />}
          >
            Create Note
          </Button>

          <SidebarNav
            activeView={activeView}
            onSelectView={onSelectView}
            tags={tags}
            activeTag={activeTag}
            onSelectTag={onSelectTag}
            searchQuery={searchQuery}
            noteCounts={noteCounts}
            onNavigate={onCloseMobile}
          />
        </div>

        {/* Remounted when the mobile sidebar opens or closes, so its menu never stays open behind it. */}
        <AccountMenu
          key={mobileOpen ? 'mobile-open' : 'mobile-closed'}
          user={user}
          onOpenSettings={onOpenSettings}
          onOpenAuth={onOpenAuth}
          onLogout={onLogout}
          logoutError={logoutError}
          onExitGuest={onExitGuest}
          onCloseMobile={onCloseMobile}
        />
      </aside>
    </>
  );
}
