// The News tab of an agent (spec 49.5): on the main assistant's page the
// block that asks for news or shows when they are written, then the items
// newest first, each with what the owner can do with it.

import { LoaderCircle } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { useT } from "../../i18n";
import type { Bot, ChatItem, PostId, TrackerId } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { useIsMain } from "../assistants/useMain";
import { useDocuments } from "../documents/useDocuments";
import { FeedBlock } from "./FeedBlock";
import { NewsEmpty } from "./NewsEmpty";
import { NewsItem } from "./NewsItem";
import { usePosts } from "./selectors";
import { useReadMarks } from "./useReadMarks";

export function NewsPane({
  bot,
  onChat,
  onFollowing,
  onOpenDocument,
}: {
  bot: Bot;
  onChat(): void;
  onFollowing(trackerId: TrackerId): void;
  onOpenDocument(item: ChatItem): void;
}) {
  const words = useT().news;
  const main = useIsMain(bot.id);
  const posts = usePosts(bot.id);
  const fresh = useReadMarks(bot.id);
  const documents = useDocuments(bot.id).items;
  const byId = useMemo(() => new Map(documents.map((item) => [item.id, item])), [documents]);
  const region = useRef<HTMLElement>(null);
  const failed = posts.error !== null;
  const empty = posts.items.length === 0;
  // Every item shown was taken off the list, and older ones are left: they
  // are read at once, instead of an empty list with a lone "Show older".
  const refill = posts.loaded && empty && posts.hasMore && !failed;
  const { loading, more } = posts;
  useEffect(() => {
    if (refill && !loading) {
      void more();
    }
  }, [refill, loading, more]);

  /** After `id` left the list: the same button of the next item, else the one before, else the list. */
  const focusAfter = (id: PostId) => {
    const at = posts.items.findIndex((post) => post.id === id);
    // Read from the page as it is now: another item may have left meanwhile.
    const all = region.current?.querySelectorAll<HTMLElement>("[data-dismiss]") ?? [];
    const left = [...all].filter((button) => button.dataset.dismiss !== id);
    (left[at] ?? left[at - 1] ?? left.at(-1) ?? region.current)?.focus();
  };

  return (
    <section
      ref={region}
      tabIndex={-1}
      aria-label={words.page.listLabel}
      className="min-h-0 flex-1 overflow-y-auto px-6 py-5 outline-none"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        {main && <FeedBlock bot={bot} />}
        {failed && (
          <Callout
            tone="danger"
            title={posts.loaded ? words.page.olderFailed : words.page.loadFailed}
            action={
              <Button size="sm" onClick={() => posts.more()}>
                {words.page.tryAgain}
              </Button>
            }
          />
        )}
        {empty ? (
          (loading || refill) && !failed ? (
            <p role="status" className="flex items-center justify-center gap-2 text-muted text-sm">
              <LoaderCircle aria-hidden size={14} className="animate-spin" />
              {words.page.loading}
            </p>
          ) : (
            posts.loaded && !posts.hasMore && <NewsEmpty bot={bot} />
          )
        ) : (
          <ul aria-label={words.page.listLabel} className="flex flex-col gap-2">
            {posts.items.map((post) => (
              <NewsItem
                key={post.id}
                post={post}
                bot={bot}
                fresh={fresh.has(post.id)}
                document={post.cardId ? byId.get(post.cardId) : undefined}
                onChat={onChat}
                onFollowing={onFollowing}
                onOpenDocument={onOpenDocument}
                onDismissed={() => focusAfter(post.id)}
              />
            ))}
          </ul>
        )}
        {posts.hasMore && !empty && (
          <div className="flex justify-center">
            <Button disabled={loading} onClick={() => posts.more()}>
              {words.page.showOlder}
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}
