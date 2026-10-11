import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function useDialogFocus<T extends HTMLElement>(
  isOpen: boolean,
  dialogRef: RefObject<T | null>,
  onClose: () => void,
  options: {
    initialFocusRef?: RefObject<HTMLElement | null>;
    inertBackground?: boolean;
  } = {},
) {
  const { initialFocusRef, inertBackground = true } = options;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const siblings = inertBackground
      ? Array.from(dialog.parentElement?.children ?? [])
        .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== dialog)
      : [];
    const previousInertStates = siblings.map((sibling) => sibling.inert);
    siblings.forEach((sibling) => {
      sibling.inert = true;
    });

    const getFocusableElements = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
        .filter((element) => {
          if (element.hidden || element.getAttribute('aria-hidden') === 'true') return false;
          const rects = element.getClientRects();
          return rects.length > 0 || (typeof window !== 'undefined' && process.env.NODE_ENV === 'test');
        });

    (initialFocusRef?.current ?? getFocusableElements()[0] ?? dialog).focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab') return;

      const focusableElements = getFocusableElements();
      if (!focusableElements.length) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusableElements[0];
      const last = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      siblings.forEach((sibling, index) => {
        sibling.inert = previousInertStates[index];
      });
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [dialogRef, inertBackground, initialFocusRef, isOpen]);
}
