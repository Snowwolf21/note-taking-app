import { create } from 'zustand';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
  action?: ToastAction;
}

interface ToastStore {
  toasts: ToastItem[];
  addToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

export const useToastStore = create<ToastStore>((set) => ({
  toasts: [],
  addToast: ({ type, message, duration = 3800, action }) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-4), { id, type, message, duration, action }], // Keep at most 5 toasts
    }));
    return id;
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
  clearToasts: () => set({ toasts: [] }),
}));

export const toast = {
  success: (message: string, duration?: number, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'success', message, duration, action }),
  error: (message: string, duration?: number, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'error', message, duration, action }),
  info: (message: string, duration?: number, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'info', message, duration, action }),
  warning: (message: string, duration?: number, action?: ToastAction) =>
    useToastStore.getState().addToast({ type: 'warning', message, duration, action }),
};
