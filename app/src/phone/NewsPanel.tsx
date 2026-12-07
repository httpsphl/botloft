// The main assistant's news on the phone (spec 49.6): what it left to read,
// newest first, with the same buttons as on the computer. Opening the tab
// reads them; those that were new keep their mark while it stays open.

import { Heart, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { postIcon } from "../features/news/icons";
import { useT } from "../i18n";
import { fromNow } from "../lib/format";
import type { Post } from "../lib/protocol.gen";
import { PhoneButton, PhoneMarkdown } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Skeleton } from "./shell/Skeleton";

interface Props {
  api: PhoneApi;
  state: PhoneState;
  name: string;
  send(text: string): Promise<boolean>;
  talkAbout(title: string): void;
  seeTracker(id: string): void;
}

export function NewsPanel({ api, state, name, send, talkAbout, seeTracker }: Props) {
  const words = useT();
  const w = words.news;
  /** The items that were not read while the tab is open. */
  const [fresh] = useState(() => new Set<string>());
  const asked = useRef("");
  const unread = state.posts.filter((post) => post.readAt === null).map((post) => post.id);
  for (const id of unread) {
    fresh.add(id);
  }
  const key = unread.join(",");
  useEffect(() => {
    // Once for each new set of unread items, not on every change.
    if (key !== "" && key !== asked.current) {
      asked.current = key;
      void api.readPosts();
    }
  }, [api, key]);

  if (!state.postsLoaded) {
    return <Skeleton label={w.page.loading} shape="cards" count={2} />;
  }
  return (
    <section aria-label={w.page.listLabel} className="flex flex-col gap-3 pb-6">
      {state.posts.length === 0 && <Empty name={name} />}
      {state.posts.map((post) => (
        <Item
          key={post.id}
          post={post}
          name={name}
          api={api}
          state={state}
          isNew={fresh.has(post.id)}
          send={send}
          talkAbout={talkAbout}
          seeTracker={
            post.trackerId && state.trackers.some((one) => one.id === post.trackerId)
              ? () => seeTracker(post.trackerId as string)
              : undefined
          }
        />
      ))}
      {state.postsMore && state.posts.length > 0 && (
        <PhoneButton
          className="flex-none"
          disabled={state.postsOlder}
          onClick={() => void api.olderPosts()}
        >
          {state.postsOlder ? w.page.loading : w.page.showOlder}
        </PhoneButton>
      )}
      <p className="text-muted text-xs">{words.phoneMain.newsOnComputer}</p>
    </section>
  );
}

function Item({
  post,
  name,
  api,
  state,
  isNew,
  send,
  talkAbout,
  seeTracker,
}: {
  post: Post;
  name: string;
  api: PhoneApi;
  state: PhoneState;
  isNew: boolean;
  send(text: string): Promise<boolean>;
  talkAbout(title: string): void;
  seeTracker: (() => void) | undefined;
}) {
  const words = useT();
  const w = words.news;
  const Icon = postIcon(post.icon);
  const [sending, setSending] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const busy = state.acting[post.id] === true;
  const titleId = `post-${post.id}`;
  return (
    <article
      aria-labelledby={titleId}
      className="flex flex-col gap-2 rounded-bubble border border-line bg-panel p-4 shadow-rest"
    >
      <div className="flex items-start gap-3">
        <Icon aria-hidden size={20} className="mt-0.5 flex-none text-ink-soft" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id={titleId} className="font-semibold text-base">
            {post.title}
          </h2>
          <span className="text-muted text-xs">
            {fromNow(post.createdAt)}
            {isNew && <span className="ml-2 font-medium text-work">{w.item.new}</span>}
          </span>
        </div>
        <button
          type="button"
          aria-label={w.item.dismiss}
          disabled={busy}
          onClick={() => void api.actOnPost(post.id, "dismiss")}
          className="inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink-soft disabled:opacity-45"
        >
          <X aria-hidden size={18} />
        </button>
      </div>
      <div className="text-ink-soft">
        <PhoneMarkdown>{post.text}</PhoneMarkdown>
      </div>
      <div className="flex flex-wrap gap-2">
        <PhoneButton
          className="flex-none"
          aria-pressed={post.liked}
          disabled={busy}
          onClick={() => void api.actOnPost(post.id, post.liked ? "unlike" : "like")}
        >
          <Heart
            aria-hidden
            size={18}
            className="mr-2"
            fill={post.liked ? "currentColor" : "none"}
          />
          {w.item.like}
        </PhoneButton>
        <PhoneButton className="flex-none" onClick={() => talkAbout(post.title)}>
          {w.item.talk}
        </PhoneButton>
        {post.action && (
          <PhoneButton
            look="primary"
            className="flex-none"
            disabled={sending}
            onClick={async () => {
              setSending(true);
              setActionFailed(false);
              const sent = await send(post.action?.prompt ?? "");
              setSending(false);
              setActionFailed(!sent);
            }}
          >
            {sending ? w.item.sending : post.action.label}
          </PhoneButton>
        )}
        {seeTracker && (
          <PhoneButton className="flex-none" onClick={seeTracker}>
            {w.item.seeFollowing}
          </PhoneButton>
        )}
      </div>
      {(actionFailed || state.actWords[post.id] === "failed") && (
        <p role="alert" className="text-danger text-sm">
          {actionFailed ? w.failed.action(name) : words.phoneMain.failed}
        </p>
      )}
    </article>
  );
}

function Empty({ name }: { name: string }) {
  const w = useT().news.empty;
  const cards = [
    [w.found.title(name), w.found.body(name)],
    [w.changed.title, w.changed.body(name)],
    [w.suggestions.title, w.suggestions.body],
  ];
  return (
    <div className="flex flex-col gap-3 py-2">
      <h2 className="font-semibold text-base">{w.title}</h2>
      <p className="text-ink-soft text-sm">{w.body(name)}</p>
      {cards.map(([title, body]) => (
        <div key={title} className="rounded-bubble border border-line bg-panel p-4">
          <p className="font-medium">{title}</p>
          <p className="text-ink-soft text-sm">{body}</p>
        </div>
      ))}
    </div>
  );
}
