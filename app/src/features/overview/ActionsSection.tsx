// What the agent did outside its folders, each with the message it was
// working on (spec 33.11). Read when the panel opens, after each reply and
// every minute while it is open, like the changes.

import {
  AppWindow,
  FilePen,
  Globe,
  type LucideIcon,
  Monitor,
  Plug,
  SquareTerminal,
} from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { ActionKind, Bot, OutsideAction } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { OriginLine } from "../chat/OriginLine";
import { connected, toolDetail, toolTitle } from "../chat/toolNames";

const EVERY_MS = 60_000;

const ICON: Record<ActionKind, LucideIcon> = {
  command: SquareTerminal,
  file: FilePen,
  browser: Globe,
  desktop: Monitor,
  chrome: AppWindow,
  connector: Plug,
};

export function ActionsSection({ bot }: { bot: Bot }) {
  const api = useApi();
  const w = useT().overview.actions;
  const id = useId();
  const [actions, setActions] = useState<OutsideAction[] | null>(null);
  // A read that failed says so, and the next one that works clears it.
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      api.call("overview.actions", { botId: bot.id }).then(
        (found) => {
          setActions(found.actions);
          setFailed(false);
        },
        () => {
          setActions(null);
          setFailed(true);
        },
      ),
    [api, bot.id],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: each reply may have done something
  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), EVERY_MS);
    return () => clearInterval(timer);
  }, [load, bot.lastReplyAt]);

  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={id} className="font-semibold text-sm">
          {w.title}
        </h3>
        <p className="text-muted text-xs">{w.hint(bot.name)}</p>
      </div>
      {actions === null ? (
        <p className="text-muted text-sm">{failed ? w.failed : w.loading}</p>
      ) : actions.length === 0 ? (
        <p className="text-muted text-sm">{w.none(bot.name)}</p>
      ) : (
        <ul aria-label={w.list(bot.name)} className="flex flex-col gap-2">
          {actions.map((action) => (
            <Action key={action.itemId} action={action} bot={bot.name} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Action({ action, bot }: { action: OutsideAction; bot: string }) {
  const t = useT();
  const w = t.overview.actions;
  const Icon = ICON[action.kind];
  // The words the chat gives the same call, and what it was about. A
  // connected tool keeps its own name: its `send_message` is not Botloft's.
  const title =
    (action.kind === "connector" ? connected(action.toolName) : null) ??
    toolTitle(action.toolName, t.tools);
  const about =
    action.kind === "connector"
      ? action.summary
      : toolDetail({ name: action.toolName, summary: action.summary, input: "{}" }, t.tools);
  const detail = action.explanation ?? about;
  return (
    <li className="flex flex-col gap-1 rounded-xl bg-bubble p-2.5">
      <p className="flex items-center gap-1.5 text-sm">
        <Icon aria-hidden className="size-3.5 flex-none text-muted" />
        <span className="min-w-0 flex-1 truncate font-medium" title={title}>
          {title}
        </span>
        <span className="shrink-0 text-muted text-xs">{when(action.at)}</span>
      </p>
      {detail && (
        <p
          className="line-clamp-2 break-words text-sm"
          title={action.explanation ? `${action.explanation}\n${action.summary}` : action.summary}
          data-selectable
        >
          {detail}
        </p>
      )}
      <OriginLine origin={action.origin} bot={bot} className="text-xs" />
      <p className="flex flex-wrap gap-x-2 text-muted text-xs">
        <span title={action.allowed === "already" ? w.alreadyHint : undefined}>
          {w.allowed[action.allowed]}
        </span>
        {action.kind === "file" && <span>{w.outside}</span>}
        {action.failed && <span className="text-danger">{w.failedCall}</span>}
      </p>
    </li>
  );
}
