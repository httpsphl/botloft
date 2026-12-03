// A document as the owner reads it (spec 48.5): the title, who wrote it
// and when, the summary in a band of the kind's color, the contents when
// it has three sections or more, then its blocks in a reading column.
// Buttons, options and the form answer the version on screen.

import { useRef } from "react";
import { useT } from "../../i18n";
import { clock, when } from "../../lib/format";
import type { Bot, CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { TONES } from "../../ui/tone";
import { CardAnswerLine } from "../cards/CardAnswerLine";
import { CardBlockView } from "../cards/CardBlockView";
import { useCardAct } from "../cards/useCardAct";
import { CONTENTS_MIN, headings, KINDS } from "./kinds";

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
  const t = useT();
  const words = t.documents;
  const { busy, act, answer } = useCardAct(item.id, card);
  const tone = KINDS[doc.kind].tone;
  const sections = headings(card.blocks);
  const page = useRef<HTMLDivElement>(null);
  const anchor = (at: number) => `doc-${item.id}-${at}`;
  // Only the panel scrolls: `scrollIntoView` would move the window's own
  // layout too.
  const go = (at: number) => {
    const scroller = page.current;
    const target = scroller?.querySelector(`#${CSS.escape(anchor(at))}`);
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
      <article
        aria-label={card.title}
        className="mx-auto flex w-full max-w-[45rem] flex-col gap-4 px-6 pt-3 pb-10"
        data-selectable
      >
        <header>
          <h1 className="text-balance font-semibold text-2xl text-ink leading-tight tracking-tight">
            {card.title}
          </h1>
          <p className="mt-1.5 text-muted text-xs">
            {words.byline(bot.name, when(item.createdAt))}
            {card.version > 1 && ` · ${t.agentCards.updated(clock(item.updatedAt))}`}
          </p>
        </header>
        <p
          className={`rounded-r-xl border-0 border-l-[3px] px-4 py-3 text-[15px] text-ink leading-relaxed ${TONES[tone].frame}`}
        >
          {doc.summary}
        </p>
        {sections.length >= CONTENTS_MIN && (
          <nav aria-label={words.contents} className="rounded-xl border border-line px-4 py-3">
            <p className="mb-1.5 font-semibold text-muted text-xs uppercase tracking-wide">
              {words.contents}
            </p>
            <ol className="flex flex-col gap-1 text-sm">
              {sections.map((section, number) => (
                <li key={section.at}>
                  <button
                    type="button"
                    onClick={() => go(section.at)}
                    className="text-left text-ink-soft transition-colors hover:text-ink hover:underline"
                  >
                    <span className="mr-2 text-muted tabular-nums">{number + 1}</span>
                    {section.text}
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}
        {card.blocks.map((block, at) => (
          <CardBlockView
            // The blocks only change all together, as a new version.
            // biome-ignore lint/suspicious/noArrayIndexKey: blocks have no ids
            key={`${card.version}-${at}`}
            block={block}
            disabled={busy || answer !== null}
            chosen={answer?.button ?? null}
            act={act}
            headingId={block.type === "heading" ? anchor(at) : undefined}
          />
        ))}
        {answer && (
          <div className="overflow-hidden rounded-xl border border-line [&>footer]:border-t-0">
            <CardAnswerLine answer={answer} bot={bot.name} />
          </div>
        )}
      </article>
    </div>
  );
}
