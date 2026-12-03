// A document in the reading panel (spec 48.5): it scrolls on its own, and
// its buttons, options and form answer the version on screen.

import { useRef } from "react";
import type { Bot, CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { ImageSource } from "../cards/imageSource";
import { useCardAct } from "../cards/useCardAct";
import { useImageReader } from "../cards/useImageReader";
import { DocumentView } from "./DocumentView";

/** Room left above a section the contents scrolled to. */
const SECTION_GAP_PX = 16;

export function DocumentBody({
  item,
  card,
  doc,
  bot,
}: {
  item: ChatItem;
  card: CardItem;
  doc: CardDocument;
  bot: Bot;
}) {
  const { busy, act } = useCardAct(item.id, card);
  const pictures = useImageReader(item.botId);
  const page = useRef<HTMLDivElement>(null);
  // Only the panel scrolls: `scrollIntoView` would move the window's own
  // layout too.
  const go = (at: number) => {
    const scroller = page.current;
    const target = scroller?.querySelector(`#${CSS.escape(`doc-${item.id}-${at}`)}`);
    if (!scroller || !target) {
      return;
    }
    const top =
      target.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop -
      SECTION_GAP_PX;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo?.({ top, behavior: still ? "auto" : "smooth" });
  };

  return (
    <div ref={page} className="min-h-0 flex-1 overflow-y-auto">
      <ImageSource.Provider value={pictures}>
        <DocumentView item={item} card={card} doc={doc} bot={bot.name} live={{ busy, act, go }} />
      </ImageSource.Provider>
    </div>
  );
}
