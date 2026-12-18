// Short notices for actions away from a form: one that failed, or one
// that went as asked (`notify`), which reads calmer.

import { X } from "lucide-react";
import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";
import { useT } from "../i18n";
import { errorText } from "../lib/api";
import { animates, EXIT_MS } from "./presence";

interface Toast {
  id: number;
  text: string;
  /** Something went as asked, not wrong. */
  done?: boolean;
  /** On its way out (motion-exit.css). */
  leaving?: boolean;
}

const toasts = createStore<{ items: Toast[] }>(() => ({ items: [] }));
let nextId = 1;
const LIFETIME_MS = 8000;

function remove(id: number): void {
  toasts.setState((state) => ({ items: state.items.filter((toast) => toast.id !== id) }));
}

/** Closes a notice: it slides back out, then goes (spec 15.3). */
export function dismiss(id: number): void {
  if (!animates()) {
    remove(id);
    return;
  }
  toasts.setState((state) => ({
    items: state.items.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)),
  }));
  setTimeout(() => remove(id), EXIT_MS);
}

/** A notice of what failed, with why when there is more to say. */
export function notifyError(what: string, error?: unknown): void {
  const id = nextId++;
  const text = error === undefined ? what : `${what}: ${errorText(error)}`;
  toasts.setState((state) => ({ items: [...state.items.slice(-3), { id, text }] }));
  setTimeout(() => dismiss(id), LIFETIME_MS);
}

/** A short notice of something that went as asked. */
export function notify(text: string): void {
  const id = nextId++;
  toasts.setState((state) => ({ items: [...state.items.slice(-3), { id, text, done: true }] }));
  setTimeout(() => dismiss(id), LIFETIME_MS);
}

/** A notice that stays while something runs; the function it returns takes it away. */
export function working(text: string): () => void {
  const id = nextId++;
  toasts.setState((state) => ({ items: [...state.items.slice(-3), { id, text, done: true }] }));
  return () => dismiss(id);
}

/** Runs `action`, reporting a failure as a toast. */
export async function attempt(what: string, action: () => Promise<unknown>): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    notifyError(what, error);
    return false;
  }
}

export function Toaster() {
  const t = useT();
  const items = useStore(toasts, (state) => state.items);
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-96 flex-col gap-2">
      {items.map((toast) => (
        <div
          key={toast.id}
          role={toast.done ? "status" : "alert"}
          data-leaving={toast.leaving || undefined}
          className={`toast pointer-events-auto flex animate-toast items-start gap-2 rounded-xl border bg-panel py-2.5 pr-2 pl-3.5 text-sm shadow-lift ${
            toast.done ? "border-line-strong" : "border-danger/45"
          }`}
        >
          <p className="min-w-0 flex-1 break-words" data-selectable>
            {toast.text}
          </p>
          <button
            type="button"
            aria-label={t.common.dismiss}
            onClick={() => dismiss(toast.id)}
            className="grid h-6 w-6 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
          >
            <X aria-hidden size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
