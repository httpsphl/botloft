// A document as the owner reads it (spec 48.5, 48.6): the title, who wrote
// it and when, the summary in a band of the kind's color, the contents when
// it has three sections or more, then its blocks in a reading column. In
// the panel (`live`), buttons, options and the form answer the version on
// screen and the contents scroll to their section; on the saved page they
// are left out, the dates are whole and a last line says where it came from.

import { useT } from "../../i18n";
import { clock, when } from "../../lib/format";
import type { CardDocument, CardItem, ChatItem } from "../../lib/protocol.gen";
import { TONES } from "../../ui/tone";
import { CardAnswerLine } from "../cards/CardAnswerLine";
import { type CardAct, CardBlockView } from "../cards/CardBlockView";
import { CONTENTS_MIN, fullDate, headings, KINDS } from "./kinds";

export interface LiveDocument {
  busy: boolean;
  act(choice: CardAct): void;
  /** Scrolls to the block `at`, a section's heading. */
  go(at: number): void;
}

export function DocumentView({
  item,
  card,
  doc,
  bot,
  live,
}: {
  item: ChatItem;
  card: CardItem;
  doc: CardDocument;
  bot: string;
  /** In the reading panel; absent on the saved page. */
  live?: LiveDocument | undefined;
}) {
  const t = useT();
  const words = t.documents;
  const answer = card.answer?.version === card.version ? card.answer : null;
  const tone = KINDS[doc.kind].tone;
  const sections = headings(card.blocks);
  const anchor = (at: number) => `doc-${item.id}-${at}`;
  const written = live ? when(item.createdAt) : fullDate(item.createdAt);
  const updated = live ? clock(item.updatedAt) : fullDate(item.updatedAt);

  return (
    <article
      aria-label={card.title}
      className="mx-auto flex w-full max-w-[45rem] flex-col gap-4 px-6 pt-3 pb-10"
      data-selectable
    >
      <header>
        {!live && (
          <p className={`mb-2 font-semibold text-xs uppercase tracking-wide ${TONES[tone].text}`}>
            {words.kinds[doc.kind]}
          </p>
        )}
        <h1 className="text-balance font-semibold text-2xl text-ink leading-tight tracking-tight">
          {card.title}
        </h1>
        <p className="mt-1.5 text-muted text-xs">
          {words.byline(bot, written)}
          {card.version > 1 && ` · ${t.agentCards.updated(updated)}`}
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
                {live ? (
                  <button
                    type="button"
                    onClick={() => live.go(section.at)}
                    className="text-left text-ink-soft transition-colors hover:text-ink hover:underline"
                  >
                    <span className="mr-2 text-muted tabular-nums">{number + 1}</span>
                    {section.text}
                  </button>
                ) : (
                  <span className="text-ink-soft">
                    <span className="mr-2 text-muted tabular-nums">{number + 1}</span>
                    {section.text}
                  </span>
                )}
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
          disabled={!live || live.busy || answer !== null}
          chosen={answer?.button ?? null}
          act={live ? live.act : () => {}}
          still={!live}
          headingId={block.type === "heading" ? anchor(at) : undefined}
        />
      ))}
      {answer && (
        <div className="overflow-hidden rounded-xl border border-line [&>footer]:border-t-0">
          <CardAnswerLine answer={answer} bot={bot} at={live ? undefined : fullDate} />
        </div>
      )}
      {!live && (
        <footer className="mt-6 border-line border-t pt-3 text-muted text-xs">
          {words.madeBy(bot, fullDate(item.updatedAt))}
        </footer>
      )}
    </article>
  );
}
