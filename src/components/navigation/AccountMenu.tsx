'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { User, LogOut, Key, MailCheck, Settings, ChevronsUpDown, type LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { AuthModalView, AuthUser } from '@/store/useAppStore';

interface MenuAction { icon: LucideIcon; label: string; danger?: boolean; run: () => void }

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

const Separator = () => <div className="h-px bg-(--border-color)/60 my-1" role="separator" />;

/** Two letters for the avatar: first and last name, else the start of the name or email. */
export function initialsOf(user: AuthUser): string {
  if (user.name) {
    const parts = user.name.trim().split(/\s+/);
    if (parts.length >= 2 && parts[0][0] && parts[1][0]) return (parts[0][0] + parts[1][0]).toUpperCase();
    return user.name.slice(0, 2).toUpperCase();
  }
  return user.email ? user.email.slice(0, 2).toUpperCase() : 'U';
}

interface AccountMenuProps {
  user: AuthUser | null;
  onOpenSettings: () => void;
  onOpenAuth: (view?: AuthModalView) => void;
  onLogout: () => void;
  logoutError: string | null;
  onExitGuest: () => void;
  onCloseMobile: () => void;
}

/** The account button at the foot of the sidebar and its menu, for a signed-in user or a guest. */
export function AccountMenu({ user, onOpenSettings, onOpenAuth, onLogout, logoutError, onExitGuest, onCloseMobile }: AccountMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  // Close when clicking outside or pressing Escape.
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setIsOpen(false); };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const initials = user ? initialsOf(user) : 'G';
  const name = user ? user.name || 'Signed In User' : 'Guest User';
  const detail = user ? user.email : 'Kept for this browser only';
  const thenCloseMobile = (open: () => void) => () => { open(); onCloseMobile(); };
  const actions: (MenuAction | 'separator')[] = user
    ? [
      { icon: Settings, label: 'Settings', run: thenCloseMobile(onOpenSettings) },
      ...(!user.emailVerified ? [{ icon: MailCheck, label: 'Verify email', run: thenCloseMobile(() => onOpenAuth('verifyEmail')) }] : []),
      { icon: Key, label: 'Change Password', run: thenCloseMobile(() => onOpenAuth('changePassword')) },
      'separator',
      { icon: LogOut, label: 'Sign out', danger: true, run: onLogout },
    ]
    : [
      { icon: Settings, label: 'Settings', run: thenCloseMobile(onOpenSettings) },
      { icon: User, label: 'Sign In / Create Account', run: thenCloseMobile(() => onOpenAuth('login')) },
      'separator',
      { icon: LogOut, label: 'Exit Guest Mode', danger: true, run: onExitGuest },
    ];

  const header: { avatar: ReactNode; title: string; badge: ReactNode; subtitle: string } = user
    ? {
      avatar: <div className="w-9 h-9 rounded-full bg-(--primary) text-(--primary-contrast) flex items-center justify-center font-bold text-xs shrink-0 shadow-sm">{initials}</div>,
      title: name,
      badge: <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-(--success-text) border border-emerald-500/20 shrink-0">Active</span>,
      subtitle: user.email,
    }
    : {
      avatar: <div className="w-9 h-9 rounded-full bg-(--bg-surface-hover) text-(--text-muted) flex items-center justify-center shrink-0 border border-(--border-color)"><User className="w-4 h-4" /></div>,
      title: 'Guest Mode',
      badge: <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-amber-500/10 text-(--warning-text) border border-amber-500/20 shrink-0">Not synced</span>,
      subtitle: 'Kept for this browser only',
    };

  return (
    <div className="pt-3 border-t border-(--border-color) relative" ref={menuRef}>
      {isOpen && (
        <div
          role="menu"
          aria-label={user ? 'User profile options' : 'Guest mode options'}
          className="absolute bottom-full left-0 right-0 mb-2 p-2 bg-(--bg-card) border border-(--border-color) rounded-2xl shadow-xl backdrop-blur-md z-50 animate-in fade-in slide-in-from-bottom-2 duration-150 space-y-1"
        >
          <div className="px-3 py-2.5 bg-(--bg-surface)/70 rounded-xl border border-(--border-color)/60 mb-1">
            <div className="flex items-center space-x-2.5">
              {header.avatar}
              <div className="overflow-hidden min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <p className="text-xs font-bold text-(--text-main) truncate">{header.title}</p>
                  {header.badge}
                </div>
                <p className="text-[11px] text-(--text-muted) truncate">{header.subtitle}</p>
              </div>
            </div>
          </div>
          <Separator />
          {actions.map((action, index) => action === 'separator'
            ? <Separator key={`separator-${index}`} />
            : <MenuItem key={action.label} icon={action.icon} label={action.label} danger={action.danger}
              onClick={() => { setIsOpen(false); action.run(); }} />)}
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`group flex min-h-11 w-full items-center justify-between rounded-xl border p-2 text-left transition-all focus-ring ${
          isOpen
            ? 'bg-(--bg-surface-hover) border-(--primary)/40 ring-1 ring-(--primary)/30'
            : 'bg-(--bg-card) border-(--border-color) hover:bg-(--bg-surface-hover)'
        }`}
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={user ? 'User profile and account options' : 'Guest user menu and options'}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-(--border-color) bg-(--bg-surface) text-xs font-bold text-(--text-main)">
            {user ? initials : <User className="h-4 w-4" aria-hidden="true" />}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-xs font-bold leading-tight text-(--text-main)">{name}</span>
            <span className="block truncate text-[11px] leading-tight text-(--text-muted)">{detail}</span>
          </span>
        </span>
        <ChevronsUpDown className="ml-1.5 h-4 w-4 shrink-0 text-(--text-muted)" aria-hidden="true" />
      </button>

      {logoutError && <p className="text-xs leading-relaxed text-(--danger-text) px-1 pt-1" role="alert">{logoutError}</p>}
    </div>
  );
}
