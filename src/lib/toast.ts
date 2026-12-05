import { create } from 'zustand';

/**
 * Minimal app-wide toasts. Call `toast('Saved')` from anywhere; render <Toaster /> (components/ui/Toaster)
 * once in a layout. Toasts are announced politely to screen readers.
 */

type Toast = { id: number; message: string };

type ToastState = {
  toasts: Toast[];
  push: (message: string, durationMs: number) => void;
  dismiss: (id: number) => void;
};

let nextId = 1;
const DEFAULT_DURATION_MS = 4000;
const MAX_VISIBLE = 3;

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  push: (message, durationMs) => {
    const id = nextId++;
    set({ toasts: [...get().toasts, { id, message }].slice(-MAX_VISIBLE) });
    window.setTimeout(() => get().dismiss(id), durationMs);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((toast) => toast.id !== id) }),
}));

export function toast(message: string, durationMs = DEFAULT_DURATION_MS): void {
  useToastStore.getState().push(message, durationMs);
}

