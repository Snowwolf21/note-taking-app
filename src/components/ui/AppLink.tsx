'use client';

import type { AnchorHTMLAttributes, MouseEvent } from 'react';

interface AppLinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'onClick'> {
  href: string;
  onNavigate: () => void;
}

/**
 * A real link inside the workspace. A plain click navigates without a reload, so the open editor
 * survives; opening in a new tab, copying the address and so on are left to the browser.
 */
export function AppLink({ onNavigate, ...props }: AppLinkProps) {
  const handleClick = (event: MouseEvent) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate();
  };
  return <a {...props} onClick={handleClick} />;
}
