'use client';

import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  FileText,
  Archive,
  FilePlus2,
  Tag as TagIcon,
  Plus,
  User,
  LogOut,
  PenTool,
  Key,
  Settings,
  ChevronsUpDown,
} from 'lucide-react';
import type { NotesView } from '@/store/useAppStore';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface SidebarProps {
  activeView: NotesView;
  onSelectView: (view: NotesView) => void;
  tags: string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  onNewNote: () => void;
  onOpenSettings: () => void;
  user: any;
  onOpenAuth: (view?: 'login' | 'register' | 'changePassword') => void;
  onLogout: () => void;
  logoutError: string | null;
  onExitGuest: () => void;
  noteCounts: { all: number; archived: number; drafts: number; tagsMap: Record<string, number> };
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  tags,
  activeTag,
  onSelectTag,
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
          <button
            onClick={() => {
              onNewNote();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-center space-x-2 py-3 px-4 bg-(--primary) text-(--primary-contrast) font-bold text-sm rounded-xl hover:opacity-90 btn-interactive focus-ring shadow-md"
            aria-label="Create New Note (Keyboard shortcut Command N)"
          >
            <Plus className="w-5 h-5" />
            <span>Create Note</span>
          </button>

          {/* Primary View Filters */}
          <nav className="space-y-1 flex flex-col items-center" aria-label="Main Views">
            <button
              onClick={() => {
                onSelectView('all');
                onCloseMobile();
              }}
              className={`w-54 flex items-center justify-between px-4 py-2.5 rounded-xl text-sm font-semibold btn-interactive focus-ring ${
                activeView === 'all' && activeTag === null
                  ? 'bg-(--primary)/15 text-(--primary) border border-(--primary)/30'
                  : 'text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover)'
              }`}
            >
              <div className="flex items-center space-x-3">
                <FileText className="w-4 h-4" />
                <span>All Notes</span>
              </div>
              <span className="px-2 py-0.5 text-xs rounded-full bg-(--bg-card) border border-(--border-color)">
                {noteCounts.all}
              </span>
            </button>

            <button
              onClick={() => {
                onSelectView('archived');
                onCloseMobile();
              }}
              className={`w-54 flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold btn-interactive focus-ring ${
                activeView === 'archived' && activeTag === null
                  ? 'bg-(--primary)/15 text-(--primary) border border-(--primary)/30'
                  : 'text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover)'
              }`}
            >
              <div className="flex items-center space-x-3">
                <Archive className="w-4 h-4" />
                <span>Archived Notes</span>
              </div>
              <span className="px-2 py-0.5 text-xs rounded-full bg-(--bg-card) border border-(--border-color)">
                {noteCounts.archived}
              </span>
            </button>

            <button
              onClick={() => {
                onSelectView('drafts');
                onCloseMobile();
              }}
              className={`w-54 flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold btn-interactive focus-ring ${
                activeView === 'drafts' && activeTag === null
                  ? 'bg-(--primary)/15 text-(--primary) border border-(--primary)/30'
                  : 'text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover)'
              }`}
            >
              <div className="flex items-center space-x-3">
                <FilePlus2 className="w-4 h-4" />
                <span>Drafts</span>
              </div>
              <span className="px-2 py-0.5 text-xs rounded-full bg-(--bg-card) border border-(--border-color)">
                {noteCounts.drafts}
              </span>
            </button>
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
                    <button
                      key={tag}
                      onClick={() => {
                        onSelectTag(tag);
                        onCloseMobile();
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm btn-interactive focus-ring ${
                        isSelected
                          ? 'bg-(--primary)/20 text-(--primary) font-bold'
                          : 'text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover)'
                      }`}
                    >
                      <span className="truncate">#{tag}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded bg-(--bg-card) border border-(--border-color)">
                        {count}
                      </span>
                    </button>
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
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 shrink-0">
                            Active
                          </span>
                        </div>
                        <p className="text-[11px] text-(--text-muted) truncate">{user.email}</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Settings Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenSettings();
                      onCloseMobile();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-(--text-main) hover:bg-(--bg-surface-hover) rounded-lg transition-colors text-left group"
                  >
                    <Settings className="w-4 h-4 text-(--text-muted) group-hover:text-(--text-main) transition-colors" />
                    <span>Settings</span>
                  </button>

                  {/* Change Password Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenAuth('changePassword');
                      onCloseMobile();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-(--text-main) hover:bg-(--bg-surface-hover) rounded-lg transition-colors text-left group"
                  >
                    <Key className="w-4 h-4 text-(--text-muted) group-hover:text-(--text-main) transition-colors" />
                    <span>Change Password</span>
                  </button>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Sign out Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors text-left group"
                  >
                    <LogOut className="w-4 h-4 text-red-400 group-hover:text-red-300 transition-colors" />
                    <span>Sign out</span>
                  </button>
                </div>
              )}

              {/* User Trigger Button */}
              <button
                type="button"
                onClick={() => setIsUserMenuOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between p-2 rounded-xl border transition-all text-left group focus-ring ${
                  isUserMenuOpen
                    ? 'bg-(--bg-surface-hover) border-(--primary)/40 ring-1 ring-(--primary)/30'
                    : 'bg-(--bg-card) border-(--border-color) hover:bg-(--bg-surface-hover)'
                }`}
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
                aria-label="User profile and account options"
              >
                <div className="flex items-center space-x-2.5 overflow-hidden min-w-0">
                  <div className="w-8 h-8 rounded-full bg-(--primary)/15 text-(--primary) flex items-center justify-center font-bold text-xs shrink-0 border border-(--primary)/20 group-hover:scale-105 transition-transform">
                    {userInitials}
                  </div>
                  <div className="overflow-hidden min-w-0">
                    <p className="text-xs font-bold text-(--text-main) truncate leading-tight">
                      {user.name || 'Signed In User'}
                    </p>
                    <p className="text-[11px] text-(--text-muted) truncate leading-tight">
                      {user.email}
                    </p>
                  </div>
                </div>
                <ChevronsUpDown className="w-4 h-4 text-(--text-muted) group-hover:text-(--text-main) shrink-0 ml-1.5 transition-colors" />
              </button>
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
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/10 text-amber-500 border border-amber-500/20 shrink-0">
                            Local Only
                          </span>
                        </div>
                        <p className="text-[11px] text-(--text-muted) truncate">Cloud sync disabled</p>
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Settings Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenSettings();
                      onCloseMobile();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-(--text-main) hover:bg-(--bg-surface-hover) rounded-lg transition-colors text-left group"
                  >
                    <Settings className="w-4 h-4 text-(--text-muted) group-hover:text-(--text-main) transition-colors" />
                    <span>Settings</span>
                  </button>

                  {/* Sign In / Register Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onOpenAuth('login');
                      onCloseMobile();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-semibold text-(--primary) hover:bg-(--primary)/10 rounded-lg transition-colors text-left group"
                  >
                    <User className="w-4 h-4 text-(--primary)" />
                    <span>Sign In / Create Account</span>
                  </button>

                  <div className="h-px bg-(--border-color)/60 my-1" role="separator" />

                  {/* Exit Guest Mode Action */}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      onExitGuest();
                    }}
                    className="w-full flex items-center space-x-2.5 px-3 py-2 text-xs font-medium text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded-lg transition-colors text-left group"
                  >
                    <LogOut className="w-4 h-4 text-red-400 group-hover:text-red-300 transition-colors" />
                    <span>Exit Guest Mode</span>
                  </button>
                </div>
              )}

              {/* Guest Trigger Button */}
              <button
                type="button"
                onClick={() => setIsUserMenuOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between p-2 rounded-xl border transition-all text-left group focus-ring ${
                  isUserMenuOpen
                    ? 'bg-(--bg-surface-hover) border-(--primary)/40 ring-1 ring-(--primary)/30'
                    : 'bg-(--bg-card) border-(--border-color) hover:bg-(--bg-surface-hover)'
                }`}
                aria-expanded={isUserMenuOpen}
                aria-haspopup="menu"
                aria-label="Guest user menu and options"
              >
                <div className="flex items-center space-x-2.5 overflow-hidden min-w-0">
                  <div className="w-8 h-8 rounded-full bg-(--bg-surface-hover) text-(--text-muted) flex items-center justify-center shrink-0 border border-(--border-color) group-hover:scale-105 transition-transform">
                    <User className="w-4 h-4" />
                  </div>
                  <div className="overflow-hidden min-w-0">
                    <p className="text-xs font-bold text-(--text-main) truncate leading-tight">
                      Guest User
                    </p>
                    <p className="text-[11px] text-(--text-muted) truncate leading-tight">
                      Cloud sync disabled
                    </p>
                  </div>
                </div>
                <ChevronsUpDown className="w-4 h-4 text-(--text-muted) group-hover:text-(--text-main) shrink-0 ml-1.5 transition-colors" />
              </button>
            </>
          )}

          {logoutError && (
            <p className="text-xs leading-relaxed text-red-400 px-1 pt-1" role="alert">
              {logoutError}
            </p>
          )}
        </div>
      </aside>
    </>
  );
}
