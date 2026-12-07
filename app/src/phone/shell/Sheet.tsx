// A sheet from the bottom of the phone (spec 28.7), in place of the
// computer's dialogs: it rises over the screen, the phone's back closes it,
// and so does dragging it down by its top or a tap outside. While `busy` it
// stays, so what it sends does not go unseen.

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n";
import { useStep } from "./useStep";

/** How far down (px), or how fast (px per ms), lets it go. */
const FAR = 96;
const FLICK = 0.5;
/** A flick still has to travel a little. */
const FLICK_MIN = 40;

export function Sheet({
  title,
  onClose,
  children,
  footer,
  busy = false,
}: {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Buttons along the bottom. */
  footer?: ReactNode;
  busy?: boolean;
}) {
  const t = useT();
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = () => {
    if (!busy) {
      onClose();
    }
  };
  const latest = useRef(close);
  latest.current = close;
  useStep(true, () => latest.current());

  useEffect(() => {
    // The field the sheet is for, if it has one; else the sheet itself.
    (panel.current?.querySelector<HTMLElement>("[data-autofocus]") ?? panel.current)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        latest.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const drag = useRef<{ y: number; at: number; dy: number } | null>(null);
  const place = (dy: number, animate: boolean) => {
    const node = panel.current;
    if (node) {
      node.style.transition = animate ? "transform 180ms ease-out" : "none";
      node.style.transform = dy > 0 ? `translateY(${dy}px)` : "";
    }
  };

  return createPortal(
    <div className="fixed inset-x-0 top-0 bottom-[var(--kb,0px)] z-40 flex flex-col justify-end">
      <div aria-hidden className="phone-scrim absolute inset-0 bg-scrim" onClick={close} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="phone-sheet relative mx-auto flex max-h-[90%] w-full max-w-md flex-col rounded-t-3xl bg-panel shadow-lift outline-none"
      >
        <header
          className="flex shrink-0 touch-none flex-col items-center px-4 pt-2"
          onPointerDown={(event) => {
            if (busy || (event.target as HTMLElement).closest("button")) {
              return;
            }
            drag.current = { y: event.clientY, at: event.timeStamp, dy: 0 };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            const state = drag.current;
            if (state) {
              state.dy = Math.max(0, event.clientY - state.y);
              place(state.dy, false);
            }
          }}
          onPointerUp={(event) => {
            const state = drag.current;
            drag.current = null;
            if (!state) {
              return;
            }
            const speed = state.dy / Math.max(1, event.timeStamp - state.at);
            if (state.dy > FAR || (state.dy > FLICK_MIN && speed > FLICK)) {
              close();
            } else {
              place(0, true);
            }
          }}
          onPointerCancel={() => {
            drag.current = null;
            place(0, true);
          }}
        >
          <span aria-hidden className="h-1.5 w-10 rounded-full bg-line-strong" />
          <div className="flex w-full items-center justify-between gap-3 py-2">
            <h2 id={titleId} className="font-semibold text-lg">
              {title}
            </h2>
            <button
              type="button"
              aria-label={t.common.close}
              disabled={busy}
              onClick={close}
              className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink-soft disabled:opacity-45"
            >
              <X aria-hidden size={20} />
            </button>
          </div>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
        {footer && (
          <footer className="flex shrink-0 gap-2 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
