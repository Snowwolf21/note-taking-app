// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Sidebar } from './Sidebar';

describe('Sidebar Component - User Button & Profile Popup', () => {
  let container: HTMLDivElement;
  let root: Root;

  const defaultProps = {
    activeView: 'all' as const,
    onSelectView: vi.fn(),
    tags: ['work', 'ideas'],
    activeTag: null,
    onSelectTag: vi.fn(),
    searchQuery: '',
    onNewNote: vi.fn(),
    onOpenSettings: vi.fn(),
    user: {
      id: 'user-1',
      name: 'Jane Doe',
      email: 'jane@example.com',
      colorTheme: 'classic',
      fontTheme: 'sans',
    },
    onOpenAuth: vi.fn(),
    onLogout: vi.fn(),
    logoutError: null,
    onExitGuest: vi.fn(),
    noteCounts: { all: 5, archived: 2, drafts: 1, trash: 0, tagsMap: { work: 3, ideas: 2 } },
    mobileOpen: false,
    onCloseMobile: vi.fn(),
  };

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('renders user trigger button with user initials and name when authenticated', () => {
    act(() => {
      root.render(<Sidebar {...defaultProps} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]');
    expect(triggerButton).not.toBeNull();
    expect(triggerButton?.textContent).toContain('JD');
    expect(triggerButton?.textContent).toContain('Jane Doe');
    expect(triggerButton?.textContent).toContain('jane@example.com');
  });

  it('toggles the profile popup menu when the user button is clicked', () => {
    act(() => {
      root.render(<Sidebar {...defaultProps} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]') as HTMLButtonElement;
    expect(container.querySelector('[role="menu"]')).toBeNull();

    // Click to open
    act(() => {
      triggerButton.click();
    });

    const menu = container.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Settings');
    expect(menu?.textContent).toContain('Change Password');
    expect(menu?.textContent).toContain('Sign out');

    // Click to close
    act(() => {
      triggerButton.click();
    });
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('invokes onOpenSettings when Settings is clicked in popup', () => {
    const onOpenSettings = vi.fn();
    act(() => {
      root.render(<Sidebar {...defaultProps} onOpenSettings={onOpenSettings} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]') as HTMLButtonElement;
    act(() => {
      triggerButton.click();
    });

    const settingsBtn = Array.from(container.querySelectorAll('button[role="menuitem"]')).find(
      (b) => b.textContent?.includes('Settings')
    ) as HTMLButtonElement;

    expect(settingsBtn).toBeDefined();
    act(() => {
      settingsBtn.click();
    });

    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('invokes onOpenAuth with changePassword when Change Password is clicked', () => {
    const onOpenAuth = vi.fn();
    act(() => {
      root.render(<Sidebar {...defaultProps} onOpenAuth={onOpenAuth} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]') as HTMLButtonElement;
    act(() => {
      triggerButton.click();
    });

    const changePasswordBtn = Array.from(container.querySelectorAll('button[role="menuitem"]')).find(
      (b) => b.textContent?.includes('Change Password')
    ) as HTMLButtonElement;

    expect(changePasswordBtn).toBeDefined();
    act(() => {
      changePasswordBtn.click();
    });

    expect(onOpenAuth).toHaveBeenCalledWith('changePassword');
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('invokes onLogout when Sign out is clicked', () => {
    const onLogout = vi.fn();
    act(() => {
      root.render(<Sidebar {...defaultProps} onLogout={onLogout} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]') as HTMLButtonElement;
    act(() => {
      triggerButton.click();
    });

    const signoutBtn = Array.from(container.querySelectorAll('button[role="menuitem"]')).find(
      (b) => b.textContent?.includes('Sign out')
    ) as HTMLButtonElement;

    expect(signoutBtn).toBeDefined();
    act(() => {
      signoutBtn.click();
    });

    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('closes popup on Escape key press', () => {
    act(() => {
      root.render(<Sidebar {...defaultProps} />);
    });

    const triggerButton = container.querySelector('button[aria-label="User profile and account options"]') as HTMLButtonElement;
    act(() => {
      triggerButton.click();
    });
    expect(container.querySelector('[role="menu"]')).not.toBeNull();

    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });

    expect(container.querySelector('[role="menu"]')).toBeNull();
  });

  it('renders Guest mode popup options when user is null', () => {
    const onOpenAuth = vi.fn();
    const onExitGuest = vi.fn();

    act(() => {
      root.render(
        <Sidebar
          {...defaultProps}
          user={null}
          onOpenAuth={onOpenAuth}
          onExitGuest={onExitGuest}
        />
      );
    });

    const guestTrigger = container.querySelector('button[aria-label="Guest user menu and options"]') as HTMLButtonElement;
    expect(guestTrigger).not.toBeNull();
    expect(guestTrigger.textContent).toContain('Guest User');

    act(() => {
      guestTrigger.click();
    });

    const menu = container.querySelector('[role="menu"]');
    expect(menu).not.toBeNull();
    expect(menu?.textContent).toContain('Guest Mode');
    expect(menu?.textContent).toContain('Settings');
    expect(menu?.textContent).toContain('Sign In / Create Account');
    expect(menu?.textContent).toContain('Exit Guest Mode');
  });
});
