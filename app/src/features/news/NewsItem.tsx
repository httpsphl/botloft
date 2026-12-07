// One news item (spec 49.5): its picture, title, text and age, with what the
// owner can do under it.

import { useId } from "react";
import { useT } from "../../i18n";
import { fromNow } from "../../lib/format";
import type { Bot, ChatItem, Post, TrackerId } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { Markdown } from "../chat/Markdown";
import { postIcon } from "./icons";
import { NewsItemActions } from "./NewsItemActions";

export function NewsItem({
  post,
  bot,
  fresh,
  document,
  onChat,
  onFollowing,
  onOpenDocument,
  onDismissed,
}: {
  post: Post;
  bot: Bot;
  /** It was unread when the tab opened (or came while it was open). */
  fresh: boolean;
  document: ChatItem | undefined;
  onChat(): void;
  onFollowing(trackerId: TrackerId): void;
  onOpenDocument(item: ChatItem): void;
  /** It was taken off the list. */
  onDismissed(): void;
}) {
  const words = useT().news.item;
  const titleId = useId();
  const Icon = postIcon(post.icon);
  return (
    <li className="flex gap-3 rounded-2xl bg-bubble px-4 py-3">
      <Icon aria-hidden size={18} strokeWidth={1.8} className="mt-0.5 shrink-0 text-ink-soft" />
      <article aria-labelledby={titleId} className="flex min-w-0 flex-1 flex-col gap-2">
        <header className="flex min-w-0 items-start gap-2">
          <h3 id={titleId} className="line-clamp-3 min-w-0 flex-1 break-words font-medium">
            {post.title}
          </h3>
          {fresh && <Badge tone="accent">{words.new}</Badge>}
          <span className="shrink-0 text-muted text-xs">{fromNow(post.createdAt)}</span>
        </header>
        <div className="text-sm">
          <Markdown text={post.text} />
        </div>
        <NewsItemActions
          post={post}
          bot={bot}
          document={document}
          onChat={onChat}
          onFollowing={onFollowing}
          onOpenDocument={onOpenDocument}
          onDismissed={onDismissed}
        />
      </article>
    </li>
  );
}
