// What the owner can do with one news item (spec 49.5): like it, talk about
// it, press its own button, open its document, see what follows it, or take
// it off the list. Each says what failed through the app's usual toast, and
// waits while its call runs.

import { BookOpenText, Eye, Heart, MessageCircle, X } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot, ChatItem, Post, TrackerId } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { startDraft } from "../chat/drafts";
import { useNewsActions } from "./actions";

export function NewsItemActions({
  post,
  bot,
  document,
  onChat,
  onFollowing,
  onOpenDocument,
  onDismissed,
}: {
  post: Post;
  bot: Bot;
  /** The document the item links to, once it is found among the agent's. */
  document: ChatItem | undefined;
  /** Shows the agent's main conversation: these items belong to no subject. */
  onChat(): void;
  onFollowing(trackerId: TrackerId): void;
  onOpenDocument(item: ChatItem): void;
  onDismissed(): void;
}) {
  const words = useT().news;
  const actions = useNewsActions();
  const [pending, setPending] = useState<"send" | "like" | "dismiss" | null>(null);
  // Only a tracker that is still there can be shown in Following.
  const followed = useApp((state) => Boolean(post.trackerId && state.trackers[post.trackerId]));

  const busy = async (
    what: "send" | "like" | "dismiss",
    failed: string,
    call: () => Promise<unknown>,
  ) => {
    setPending(what);
    const done = await attempt(failed, call);
    setPending(null);
    return done;
  };
  const talk = () => {
    // What the owner already started writing in the main conversation is
    // theirs: it stays. Either way the chat opens with the keyboard in it.
    startDraft(bot.id, words.item.about(post.title));
    onChat();
  };
  const press = async () => {
    const prompt = post.action?.prompt;
    if (prompt === undefined) {
      return;
    }
    // Sent without a conversation: it goes to the main one.
    if (await busy("send", words.failed.action(bot.name), () => actions.send(bot.id, prompt))) {
      onChat();
    }
  };
  const like = () =>
    busy("like", words.failed.like, () =>
      post.liked ? actions.unlike(post.id) : actions.like(post.id),
    );
  const dismiss = async () => {
    if (await busy("dismiss", words.failed.dismiss, () => actions.dismiss(post.id))) {
      onDismissed();
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={post.liked}
        disabled={pending === "like"}
        onClick={like}
        className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 font-medium text-sm transition-colors duration-150 disabled:opacity-45 ${
          post.liked
            ? "border-line-strong bg-sunken text-ink"
            : "border-transparent text-ink-soft hover:bg-sunken hover:text-ink"
        }`}
      >
        <Heart aria-hidden size={14} fill={post.liked ? "currentColor" : "none"} />
        {words.item.like}
      </button>
      <Button size="sm" variant="ghost" icon={MessageCircle} onClick={talk}>
        {words.item.talk}
      </Button>
      {post.action && (
        <Button size="sm" variant="primary" disabled={pending === "send"} onClick={press}>
          {pending === "send" ? words.item.sending : post.action.label}
        </Button>
      )}
      {document && (
        <Button
          size="sm"
          variant="ghost"
          icon={BookOpenText}
          onClick={() => onOpenDocument(document)}
        >
          {words.item.openDocument}
        </Button>
      )}
      {followed && (
        <Button
          size="sm"
          variant="ghost"
          icon={Eye}
          onClick={() => post.trackerId && onFollowing(post.trackerId)}
        >
          {words.item.seeFollowing}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        icon={X}
        label={words.item.dismiss}
        data-dismiss={post.id}
        disabled={pending === "dismiss"}
        className="ml-auto"
        onClick={dismiss}
      />
    </div>
  );
}
