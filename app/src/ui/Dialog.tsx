import { X } from "lucide-react";
import { type ReactNode, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useT } from "../i18n";
import { Button } from "./Button";
import { exitDialog } from "./dialogExit";
import { useModal } from "./useModal";

interface DialogProps {
  title: string;
  onClose(): void;
  children: ReactNode;
  /** Buttons along the bottom edge. */
  footer?: ReactNode;
  /** `xl` for a list to browse, such as the agency. */
  width?: "md" | "lg" | "xl";
}

const WIDTHS = { md: "max-w-md", lg: "max-w-2xl", xl: "max-w-4xl" } as const;

/**
 * A modal panel. Escape and the close button call `onClose`; while it is
 * open it holds the keyboard (useModal.ts). It pops in,
 * and fades out however its owner closes it (dialogExit.ts). It sits on the
 * page itself, not inside its owner: an old chat row that skips its paint
 * while out of view (offscreen.css), or a pane still sliding in, would hold
 * a fixed box inside it and cut it.
 */
export function Dialog({ title, onClose, children, footer, width = "md" }: DialogProps) {
  const t = useT();
  const titleId = useId();
  const backdrop = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = backdrop.current;
    return () => exitDialog(node);
  }, []);
  useModal(backdrop, panel, onClose);

  return createPortal(
    <div
      ref={backdrop}
      className="fixed inset-0 z-40 grid animate-fade place-items-center bg-scrim p-6"
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        // Takes the keyboard when nothing inside asks for it, so a screen
        // reader reads the title first.
        tabIndex={-1}
        className={`flex max-h-full w-full animate-pop flex-col overflow-hidden rounded-2xl border border-line bg-panel shadow-lift outline-none ${WIDTHS[width]}`}
      >
        {/* No line under the title: the space sets it apart, as in a sheet. */}
        <header className="flex h-14 shrink-0 items-center justify-between pr-3 pl-6">
          <h2 id={titleId} className="font-semibold text-lg tracking-tight">
            {title}
          </h2>
          <Button variant="ghost" icon={X} label={t.common.close} onClick={onClose} />
        </header>
        <div className="min-h-0 overflow-y-auto px-6 pt-1 pb-5">{children}</div>
        {footer && (
          <footer className="flex shrink-0 justify-end gap-2 border-line border-t px-6 py-3.5">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
