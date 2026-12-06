'use client';

import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Archive,
  FilePlus2,
  Trash2,
  Tag as TagIcon,
  Plus,
  User,
  LogOut,
  PenTool,
  Key,
  MailCheck,
  Settings,
  ChevronsUpDown,
  type LucideIcon,
} from 'lucide-react';
import { buildNoteUrl, type NotesView } from '@/lib/note-url';
import { AppLink } from '@/components/ui/AppLink';
import { Button } from '@/components/ui/Button';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import type { AuthModalView, AuthUser } from '@/store/useAppStore';

const VIEWS: { view: NotesView; label: string; icon: LucideIcon }[] = [
  { view: 'all', label: 'All Notes', icon: FileText },
  { view: 'archived', label: 'Archived Notes', icon: Archive },
  { view: 'drafts', label: 'Drafts', icon: FilePlus2 },
  { view: 'trash', label: 'Trash', icon: Trash2 },
];

const navLinkClass = (isActive: boolean) =>
  `flex min-h-11 w-full items-center justify-between rounded-xl border px-3 text-sm font-semibold btn-interactive focus-ring ${
    isActive
      ? 'border-(--primary)/30 bg-(--primary)/15 text-(--primary)'
      : 'border-transparent text-(--text-muted) hover:bg-(--bg-surface-hover) hover:text-(--text-main)'
  }`;

function MenuItem({ icon: Icon, label, danger = false, onClick }: { icon: LucideIcon; label: string; danger?: boolean; onClick: () => void }) {
  return (
    <Button
      role="menuitem"
      variant="ghost"
      size="sm"
      fullWidth
      onClick={onClick}
      className={`justify-start ${danger ? 'text-(--danger-text) hover:text-(--danger-text)' : 'text-(--text-main)'}`}
      leftIcon={<Icon className="h-4 w-4" aria-hidden="true" />}
    >
      {label}
    </Button>
  );
}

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
  noteCounts: { all: number; archived: number; drafts: number; trash: number; tagsMap: Record<string, number> };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  tags,
  activeTag,
  onSelectTag,
  searchQuery,
  onNewNote,
  onOpenSettings,
  user,
  onOpenAuth,
  onLogout,
  logoutError,
  onExitGuest,
  noteCounts,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const sidebarRef = useRef<HTMLElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  useDialogFocus(mobileOpen, sidebarRef, onCloseMobile, { inertBackground: false });

  // Close profile popup when clicking outside or pressing Escape
  useEffect(() => {
    if (!isUserMenuOpen) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsUserMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isUserMenuOpen]);

  // Reset menu state when mobile sidebar closes
  useEffect(() => {
    if (!mobileOpen) {
      setIsUserMenuOpen(false);
    }
  }, [mobileOpen]);

  // Compute user initials for avatar
  const userInitials = useMemo(() => {
    if (!user) return 'G';
    if (user.name) {
      const parts = user.name.trim().split(/\s+/);
      if (parts.length >= 2 && parts[0][0] && parts[1][0]) {
        return (parts[0][0] + parts[1][0]).toUpperCase();
      }
      return user.name.slice(0, 2).toUpperCase();
    }
    if (user.email) {
      return user.email.slice(0, 2).toUpperCase();
    }
    return 'U';
  }, [user]);

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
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
          {/* Logo Brand Header */}
          <div className="flex items-center justify-between px-2 pt-2">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-(--primary) text-(--primary-contrast) rounded-xl shadow-md">
                <PenTool className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-(--text-main)">
                  Inkwell
                </h1>
                <p className="text-[10px] text-(--text-muted) font-medium">Smart Notes Workspace</p>
              </div>
            </div>
          </div>

          {/* New Note CTA */}
          <Button
            size="lg"
            fullWidth
            data-opens-editor
            onClick={() => {
              onNewNote();
              onCloseMobile();
            }}
            className="text-sm"
            aria-label="Create New Note (Keyboard shortcut Command N)"
            leftIcon={<Plus className="h-5 w-5" aria-hidden="true" />}
          >
            Create Note
          </Button>

          {/* Primary View Filters */}
          <nav className="space-y-1 p-0.5" aria-label="Main Views">
            {/* New notes are never drafts; that view stays for the ones people already have. */}
            {VIEWS.filter(({ view }) => view !== 'drafts' || noteCounts.drafts > 0 || activeView === 'drafts').map(({ view, label, icon: Icon }) => {
              const isActive = activeView === view && activeTag === null;
              return (
                <AppLink
                  key={view}
                  href={buildNoteUrl({ view, noteId: null, isNew: false, tag: null, search: '' })}
                  onNavigate={() => {
                    onSelectView(view);
                    onCloseMobile();
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={navLinkClass(isActive)}
                >
                  <span className="flex items-center gap-3">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {label}
                  </span>
                  <span className="rounded-full border border-(--border-color) bg-(--bg-card) px-2 py-0.5 text-xs">{noteCounts[view]}</span>
                </AppLink>
              );
            })}
          </nav>
              
          {/* Tags Navigation */}
          <div className="space-y-2 pt-2 border-t border-(--border-color)">
            <div className="px-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-(--text-muted)">
              <span className="flex items-center space-x-1.5">
                <TagIcon className="w-3.5 h-3.5 text-(--primary)" />
                <span>Tags</span>
              </span>
              <span>{tags.length}</span>
            </div>

            {tags.length === 0 ? (
              <p className="px-3 text-xs text-(--text-muted) italic">No tags added yet.</p>
            ) : (
              <div className="space-y-0.5 max-h-48 overflow-y-auto">
                {tags.map((tag) => {
                  const isSelected = activeTag === tag;
                  const count = noteCounts.tagsMap[tag] || 0;
                  return (
                    <AppLink
                      key={tag}
                      href={buildNoteUrl({ view: activeView, noteId: null, isNew: false, tag, search: searchQuery })}
                      onNavigate={() => {
                        onSelectTag(tag);
                        onCloseMobile();
                      }}
                      aria-current={isSelected ? 'page' : undefined}
                      className={navLinkClass(isSelected)}
                    >
                      <span className="truncate">#{tag}</span>
                      <span className="rounded-full border border-(--border-color) bg-(--bg-card) px-2 py-0.5 text-xs">{count}</span>
                    </AppLink>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer Settings & Account */}
        <div className="pt-3 border-t border-(--border-color) relative" ref={userMenuRef}>
          {user ? (
            <>
              {/* User Profile Popup Menu */}
              {isUserMenuOpen && (
                <div
                  role="menu"
                  aria-label="User profile options"
                  className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-(--bg-card) border border-(--border-color) rounded-2xl shadow-xl backdrop-blur-md z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 space-y-1"
                >
                  {/* User Profile Summary Header */}
                  <div className="px-3 py-2.5 bg-(--bg-surface)/70 rounded-xl border border-(--border-color)/60 mb-1">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-9 h-9 rounded-full bg-(--primary) text-(--primary-contrast) flex items-center justify-center font-bold text-xs shrink-0 shadow-sm">
                        {userInitials}
                      </div>
                      <div className="overflow-hidden min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-bold text-(--text-main) truncate">
                            {user.name || 'Signed In User'}
                          </p>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-(--success-text) border border-emerald-500/20 shrink-0">
                            Active
                          </span>
                        </div>
                        <p className="text-[11px] text-(--text-muted) truncate">{user.email}</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Settings Action */}
                  <MenuItem icon={Settings} label="Settings" onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenSettings();
                      onCloseMobile();
                    }} />

                  {!user.emailVerified && (
                    <MenuItem icon={MailCheck} label="Verify email" onClick={() => {
                        setIsUserMenuOpen(false);
                        onOpenAuth('verifyEmail');
                        onCloseMobile();
                      }} />
                  )}

                  {/* Change Password Action */}
                  <MenuItem icon={Key} label="Change Password" onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenAuth('changePassword');
                      onCloseMobile();
                    }} />

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Sign out Action */}
                  <MenuItem icon={LogOut} label="Sign out" danger onClick={() => {
                      setIsUserMenuOpen(false);
                      onLogout();
                    }} />
                </div>
              )}

            </>
          ) : (
            <>
              {/* Guest Profile Popup Menu */}
              {isUserMenuOpen && (
                <div
                  role="menu"
                  aria-label="Guest mode options"
                  className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-(--bg-card) border border-(--border-color) rounded-2xl shadow-xl backdrop-blur-md z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 space-y-1"
                >
                  <div className="px-3 py-2.5 bg-(--bg-surface)/70 rounded-xl border border-(--border-color)/60 mb-1">
                    <div className="flex items-center space-x-2.5">
                      <div className="w-9 h-9 rounded-full bg-(--bg-surface-hover) text-(--text-muted) flex items-center justify-center shrink-0 border border-(--border-color)">
                        <User className="w-4 h-4" />
                      </div>
                      <div className="overflow-hidden min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-bold text-(--text-main) truncate">Guest Mode</p>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/10 text-(--warning-text) border border-amber-500/20 shrink-0">
                            Not synced
                          </span>
                        </div>
                        <p className="text-[11px] text-(--text-muted) truncate">Kept for this browser only</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Settings Action */}
                  <MenuItem icon={Settings} label="Settings" onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenSettings();
                      onCloseMobile();
                    }} />

                  {/* Sign In / Register Action */}
                  <MenuItem icon={User} label="Sign In / Create Account" onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenAuth('login');
                      onCloseMobile();
                    }} />

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Exit Guest Mode Action */}
                  <MenuItem icon={LogOut} label="Exit Guest Mode" danger onClick={() => {
                      setIsUserMenuOpen(false);
                      onExitGuest();
                    }} />
                </div>
              )}

            </>
          )}

          <button
            type="button"
            onClick={() => setIsUserMenuOpen((prev) => !prev)}
            className={`group flex min-h-11 w-full items-center justify-between rounded-xl border p-2 text-left transition-all focus-ring ${
              isUserMenuOpen
                ? 'bg-(--bg-surface-hover) border-(--primary)/40 ring-1 ring-(--primary)/30'
                : 'bg-(--bg-card) border-(--border-color) hover:bg-(--bg-surface-hover)'
            }`}
            aria-expanded={isUserMenuOpen}
            aria-haspopup="menu"
            aria-label={user ? 'User profile and account options' : 'Guest user menu and options'}
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-(--border-color) bg-(--bg-surface) text-xs font-bold text-(--text-main)">
                {user ? userInitials : <User className="h-4 w-4" aria-hidden="true" />}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-bold leading-tight text-(--text-main)">{user ? user.name || 'Signed In User' : 'Guest User'}</span>
                <span className="block truncate text-[11px] leading-tight text-(--text-muted)">{user ? user.email : 'Kept for this browser only'}</span>
              </span>
            </span>
            <ChevronsUpDown className="ml-1.5 h-4 w-4 shrink-0 text-(--text-muted)" aria-hidden="true" />
          </button>

          {logoutError && (
            <p className="text-xs leading-relaxed text-(--danger-text) px-1 pt-1" role="alert">
              {logoutError}
            </p>
          )}
        </div>
      </aside>
    </>
  );
}
