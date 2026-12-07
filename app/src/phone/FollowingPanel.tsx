// What the main assistant follows, on the phone (spec 49.6): the list as on
// the computer, one open at a time with what its checks found, and the
// buttons a thumb needs (check now, pause, resume, talk). Asking to follow
// something new starts in the chat, as on the computer.

import { Eye, Target } from "lucide-react";
import { useState } from "react";
import { metaLine } from "../features/trackers/trackerText";
import { useT } from "../i18n";
import { fromNow } from "../lib/format";
import type { Tracker, TrackerKind } from "../lib/protocol.gen";
import { sortTrackers } from "./mainTalk";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { StartSheet } from "./StartSheet";
import { Skeleton } from "./shell/Skeleton";

interface Props {
  api: PhoneApi;
  state: PhoneState;
  name: string;
  send(text: string): Promise<boolean>;
  opened: string | null;
  setOpened(id: string | null): void;
  toChat(): void;
}

export function FollowingPanel({ api, state, name, send, opened, setOpened, toChat }: Props) {
  const words = useT();
  const w = words.trackers;
  const [starting, setStarting] = useState<TrackerKind | null>(null);
  const open = (tracker: Tracker) => {
    if (opened === tracker.id) {
      setOpened(null);
      return;
    }
    setOpened(tracker.id);
    void api.trackerUpdates(tracker.id);
    if (tracker.attention) {
      void api.actOnTracker(tracker.id, "seen");
    }
  };

  if (!state.trackersLoaded) {
    return <Skeleton label={words.phoneMain.loading} shape="cards" count={2} />;
  }
  const list = sortTrackers(state.trackers, opened);
  return (
    <section aria-label={w.page.listLabel} className="flex flex-col gap-3 pb-6">
      <p className="text-ink-soft text-sm">{w.page.intro(name)}</p>
      <div className="flex gap-2">
        <PhoneButton onClick={() => setStarting("watch")}>{w.page.newWatch}</PhoneButton>
        <PhoneButton onClick={() => setStarting("goal")}>{w.page.newGoal}</PhoneButton>
      </div>

      {list.length === 0 && (
        <div className="flex flex-col gap-2 py-2">
          <h2 className="font-semibold text-base">{w.page.emptyTitle}</h2>
          <p className="text-ink-soft text-sm">{w.page.emptyBody(name)}</p>
          {w.page.examples.map((example, index) => (
            <PhoneButton
              key={example}
              className="flex-none justify-start text-left"
              onClick={() => setStarting(index === w.page.examples.length - 1 ? "goal" : "watch")}
            >
              {example}
            </PhoneButton>
          ))}
        </div>
      )}

      {list.map((tracker) => (
        <Row
          key={tracker.id}
          tracker={tracker}
          name={name}
          api={api}
          state={state}
          isOpen={opened === tracker.id}
          toggle={() => open(tracker)}
          toChat={toChat}
        />
      ))}
      {list.length > 0 && (
        <p className="text-muted text-xs">{words.phoneMain.followingOnComputer}</p>
      )}

      {starting && (
        <StartSheet
          title={w.start[starting].title}
          explain={w.start[starting].explain(name)}
          field={w.start[starting].field}
          placeholder={w.start[starting].placeholder}
          go={w.start[starting].go(name)}
          failed={w.start.sendFailed(name)}
          send={(what) => send(w.start[starting].phrase(what))}
          close={() => setStarting(null)}
        />
      )}
    </section>
  );
}

function Row({
  tracker,
  name,
  api,
  state,
  isOpen,
  toggle,
  toChat,
}: {
  tracker: Tracker;
  name: string;
  api: PhoneApi;
  state: PhoneState;
  isOpen: boolean;
  toggle(): void;
  toChat(): void;
}) {
  const words = useT();
  const w = words.trackers;
  const Icon = tracker.kind === "goal" ? Target : Eye;
  const busy = state.acting[tracker.id] === true;
  const word = state.actWords[tracker.id];
  const said =
    word === "started"
      ? w.actions.checkStarted(name)
      : word === "checking"
        ? w.actions.checking(name)
        : word === "notStarted"
          ? w.actions.notStarted
          : word === "failed"
            ? words.phoneMain.failed
            : null;
  return (
    <article className="flex flex-col gap-3 rounded-bubble border border-line bg-panel p-4 shadow-rest">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={toggle}
        className="flex items-start gap-3 text-left"
      >
        <Icon aria-hidden size={20} className="mt-0.5 flex-none text-ink-soft" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-semibold text-base">{tracker.title}</span>
          <span className="text-ink-soft text-sm">{tracker.status || w.row.noStatus}</span>
          <span className="text-muted text-xs">
            {[tracker.category, metaLine(tracker, undefined, w.row, words.routines)]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        {tracker.attention && (
          <span
            role="img"
            aria-label={w.row.attention}
            className="mt-1.5 h-2.5 w-2.5 flex-none rounded-full bg-work"
          />
        )}
      </button>

      {isOpen && (
        <>
          <Timeline id={tracker.id} state={state} />
          <div className="flex flex-wrap gap-2">
            {tracker.state === "active" && (
              <PhoneButton
                look="primary"
                className="flex-none"
                disabled={busy}
                onClick={() => void api.actOnTracker(tracker.id, "check")}
              >
                {w.actions.checkNow}
              </PhoneButton>
            )}
            {tracker.state !== "done" && (
              <PhoneButton
                className="flex-none"
                disabled={busy}
                onClick={() =>
                  void api.actOnTracker(tracker.id, tracker.state === "paused" ? "resume" : "pause")
                }
              >
                {tracker.state === "paused" ? w.actions.resume : w.actions.pause}
              </PhoneButton>
            )}
            <PhoneButton className="flex-none" onClick={toChat}>
              {w.actions.talk}
            </PhoneButton>
          </div>
        </>
      )}
      {said && (
        <p role={word === "failed" ? "alert" : "status"} className="text-ink-soft text-sm">
          {said}
        </p>
      )}
    </article>
  );
}

function Timeline({ id, state }: { id: string; state: PhoneState }) {
  const words = useT();
  const w = words.trackers.open;
  const updates = state.updates[id];
  if (!updates) {
    return <p className="text-muted text-sm">{words.phoneMain.timelineLoading}</p>;
  }
  if (updates.length === 0) {
    return <p className="text-muted text-sm">{w.timelineEmpty}</p>;
  }
  const level = {
    info: w.levelInfo,
    change: w.levelChange,
    attention: w.levelAttention,
    done: w.levelDone,
  };
  return (
    <section aria-label={w.timeline} className="flex flex-col gap-2 border-line border-t pt-3">
      <h3 className="font-medium text-sm">{w.timeline}</h3>
      <ol className="flex flex-col gap-2">
        {updates.map((update) => (
          <li key={update.id} className="flex flex-col gap-0.5">
            <span className="text-muted text-xs">
              {level[update.level]} · {fromNow(update.at)}
            </span>
            {update.text && <span className="text-sm">{update.text}</span>}
            {update.note && <span className="text-ink-soft text-sm">{update.note}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
