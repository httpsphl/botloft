// What an agent does in a turn, on the phone (spec 28.12): each tool call as
// one line that says how it went and opens to what it used, the end of a
// turn that was stopped or changed the list of steps, the list while the
// agent works (45.2) and Stop (9.2).

import { Check, ChevronRight, LoaderCircle, Wrench, X } from "lucide-react";
import { useState } from "react";
import { EditCounts } from "../features/chat/EditDiff";
import { StepsCard, TurnTodos } from "../features/chat/TodoCard";
import { toolTitle } from "../features/chat/toolNames";
import { useT } from "../i18n";
import { duration } from "../lib/format";
import type { PhoneItem, ToolStatus } from "../lib/protocol.gen";
import { can } from "./hello";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { ToolSheet } from "./ToolSheet";
import type { Convo } from "./talk";

type ToolLine = Extract<PhoneItem, { kind: "tool" }>;
type TurnEnd = Extract<PhoneItem, { kind: "turn" }>;

function Status({ status }: { status: ToolStatus | undefined }) {
  const t = useT().chat.tools;
  switch (status) {
    case "running":
      return (
        <LoaderCircle
          aria-label={t.running}
          size={15}
          className="shrink-0 animate-spin text-work"
        />
      );
    case "done":
      return <Check aria-label={t.done} size={15} className="shrink-0 text-ok" />;
    case "failed":
      return <X aria-label={t.failed} size={15} className="shrink-0 text-danger" />;
    default:
      return <Wrench aria-hidden size={15} className="shrink-0 text-muted" />;
  }
}

/** A tool call: how it went, its name and what it was about; a tap opens it. */
export function ToolRow({
  item,
  api,
  state,
}: {
  item: ToolLine;
  api: PhoneApi;
  state: PhoneState;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  if (!item.name) {
    // From a computer older than the line's details, or the names of files.
    return <p className="break-words text-muted text-xs">{t.phone.chats.tool(item.summary)}</p>;
  }
  const title = toolTitle(item.name, t.tools);
  const line = (
    <>
      <Status status={item.status} />
      <span className="shrink-0 font-medium">{title}</span>
      <span className="min-w-0 flex-1 truncate font-mono text-muted text-xs">{item.summary}</span>
      {item.lines && item.status !== "failed" && <EditCounts lines={item.lines} />}
    </>
  );
  if (!can(state, "tools")) {
    return <div className="flex min-h-9 items-center gap-2 px-1 text-sm">{line}</div>;
  }
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg px-1 text-left text-sm active:bg-sunken"
      >
        {line}
        <span className="sr-only">, {t.phoneTurn.more}</span>
        <ChevronRight aria-hidden size={16} className="shrink-0 text-muted" />
      </button>
      {open && (
        <ToolSheet
          itemId={item.id}
          name={item.name}
          title={title}
          api={api}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** The end of a turn the owner stopped, or that changed the list of steps. */
export function TurnLine({ item }: { item: TurnEnd }) {
  const run = useT().chat.run;
  const time = duration(item.durationMs);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="px-1 text-muted text-xs">
        {item.quiet
          ? run.stoppedByBotloft(time, null)
          : item.stopped
            ? run.stoppedByOwner(time, null)
            : run.done(time, null)}
      </p>
      {item.todos && item.todos.length > 0 && <TurnTodos todos={item.todos} />}
    </div>
  );
}

/** The list over the box while the agent works; folded at first, to one line. */
export function LiveSteps({ convo, name }: { convo: Convo; name: string }) {
  if (!convo.working || convo.todos.length === 0) {
    return null;
  }
  return (
    <StepsCard
      todos={convo.todos}
      name={name}
      foldKey={`phone:${convo.botId}`}
      foldedAtFirst
      className=""
    />
  );
}

/** Stops what the agent is doing, as the computer's Stop does. */
export function StopButton({ api, botId, name }: { api: PhoneApi; botId: string; name: string }) {
  const w = useT().phoneTurn;
  const [stopping, setStopping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stop = async () => {
    setStopping(true);
    setError(null);
    const done = await api.stopAgent(botId);
    setStopping(false);
    if (!done.ok) {
      setError(w.stopFailed[done.reason ?? "failed"] ?? w.stopFailed.failed ?? "");
    }
  };
  return (
    <div className="flex flex-none flex-col items-end gap-1">
      <PhoneButton
        look="danger"
        aria-label={stopping ? undefined : w.stopLabel(name)}
        disabled={stopping}
        onClick={() => void stop()}
        className="flex-none"
      >
        {stopping ? w.stopping : w.stop}
      </PhoneButton>
      {error && (
        <p role="alert" className="max-w-48 text-right text-danger text-xs">
          {error}
        </p>
      )}
    </div>
  );
}
