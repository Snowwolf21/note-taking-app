'use client';

import { useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Dialog } from '@/components/ui';

interface ConfirmModalProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onConfirm,
  onClose,
}: ConfirmModalProps) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  if (!isOpen) return null;

  return (
    <Dialog title={title} icon={AlertTriangle} tone="danger" onClose={onClose} initialFocusRef={confirmRef}>
      <p className="text-sm leading-relaxed text-(--text-muted)">{message}</p>
      <div className="flex items-center justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{cancelLabel}</Button>
        <Button ref={confirmRef} variant="danger" onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </Dialog>
  );
}
