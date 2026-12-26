// A picture as big as the window allows (spec 15.1), to look into: a click
// goes to a point and back, the wheel or two fingers bring it closer, a drag
// moves it, and there are buttons and keys for the same (zoomer.ts). It
// closes with Escape, its button or a click beside it. It sits on the page
// itself, out of the chat's moving parts, so nothing it is inside can hold
// it.

import { Minus, Plus, X } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "../../i18n";
import { exitDialog } from "../../ui/dialogExit";
import { useModal } from "../../ui/useModal";
import { Zoomer } from "./zoomer";

const ROUND =
  "grid size-9 pointer-coarse:size-11 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/15 hover:text-white disabled:pointer-events-none disabled:opacity-40";

export function ImageViewer({
  src,
  name,
  onClose,
}: {
  src: string;
  name: string;
  onClose(): void;
}) {
  const t = useT();
  const p = t.files.picture;
  const titleId = useId();
  const backdrop = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLDivElement>(null);
  const picture = useRef<HTMLImageElement>(null);
  const zoomer = useRef<Zoomer>(null);
  const percent = useRef<HTMLSpanElement>(null);
  const [end, setEnd] = useState<"whole" | "closest" | null>("whole");
  useLayoutEffect(() => {
    const node = backdrop.current;
    return () => exitDialog(node);
  }, []);
  useEffect(() => {
    if (!backdrop.current || !room.current || !picture.current) {
      return;
    }
    const zoom = new Zoomer(room.current, picture.current, (told) => {
      // Written here and not by React: it changes with every move of a pinch.
      if (percent.current) {
        percent.current.textContent = `${told.percent}%`;
      }
      setEnd(told.percent <= 100 ? "whole" : told.closest ? "closest" : null);
    });
    zoomer.current = zoom;
    return zoom.attach(backdrop.current);
  }, []);
  // Its close button takes the keyboard, and it goes back where the owner
  // was when it closes.
  useModal(backdrop, backdrop, onClose);

  return createPortal(
    // A click on the dark around the picture closes it; Escape does too.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the button close it from the keyboard
    <div
      ref={backdrop}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      onClick={(event) => event.target === event.currentTarget && onClose()}
      className="fixed inset-0 z-40 flex animate-fade flex-col touch-none overflow-hidden bg-black/85 p-4 outline-none"
    >
      {/* Brought closer, the picture goes under the bars: the dark behind
          the name keeps it readable. */}
      <div className="pointer-events-none relative z-10 -mx-4 -mt-4 flex shrink-0 items-center gap-3 bg-linear-to-b from-black/70 to-transparent px-4 pt-4 pb-3 text-white">
        <h2 id={titleId} className="min-w-0 flex-1 truncate font-medium text-sm">
          <span className="sr-only">{p.viewer(name)}</span>
          <span aria-hidden>{name}</span>
        </h2>
        <button
          type="button"
          data-autofocus
          aria-label={t.common.close}
          title={t.common.close}
          onClick={onClose}
          className={`pointer-events-auto ${ROUND}`}
        >
          <X aria-hidden size={18} />
        </button>
      </div>
      {/* Clicks around the picture pass through to the dark behind it. The
          one cell is as big as the room, so a tall picture fits in it. */}
      <div
        ref={room}
        className="pointer-events-none grid min-h-0 flex-1 animate-pop grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] place-items-center"
      >
        <img
          ref={picture}
          src={src}
          alt={name}
          draggable={false}
          className="picture-zoom pointer-events-auto max-h-full max-w-full object-contain"
        />
      </div>
      <fieldset
        aria-label={p.size}
        className="relative z-10 mt-3 flex shrink-0 items-center self-center rounded-full border border-white/15 bg-black/70 p-0.5 text-white"
      >
        <button
          type="button"
          aria-label={p.farther}
          title={p.farther}
          disabled={end === "whole"}
          onClick={() => zoomer.current?.farther()}
          className={ROUND}
        >
          <Minus aria-hidden size={16} />
        </button>
        <button
          type="button"
          aria-label={p.whole}
          title={p.whole}
          onClick={() => zoomer.current?.whole()}
          className="h-9 min-w-14 pointer-coarse:h-11 rounded-full px-2 text-center text-sm text-white/80 tabular-nums transition-colors hover:bg-white/15 hover:text-white"
        >
          <span ref={percent}>100%</span>
        </button>
        <button
          type="button"
          aria-label={p.closer}
          title={p.closer}
          disabled={end === "closest"}
          onClick={() => zoomer.current?.closer()}
          className={ROUND}
        >
          <Plus aria-hidden size={16} />
        </button>
      </fieldset>
    </div>,
    document.body,
  );
}
