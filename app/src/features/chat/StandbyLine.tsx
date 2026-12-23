// The line at the end of the chat while an agent that ended its turn still
// has something running (spec 7.11): where its dots were while it worked,
// so nobody takes the quiet for a frozen agent. A wait that says how long
// counts its seconds down; anything else says since when it runs, and that
// the agent goes on after it where its engine brings it back (Claude Code
// does; Codex waits for the next message). It leaves as the agent goes on.

import { Hourglass } from "lucide-react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Bot } from "../../lib/protocol.gen";
import { BotAvatar } from "../bots/BotAvatar";
import { moodOf } from "../bots/mascotMood";
import { countdown, type Standby } from "../bots/standby";
import { BACKGROUND_ICONS } from "../overview/BackgroundSection";
import { useLeft } from "./useLeft";

export function StandbyLine({ bot, standby }: { bot: Bot; standby: Standby }) {
  const t = useT().standby;
  const left = useLeft(standby.until);
  const { task } = standby;
  const timed = standby.until !== null;
  const Icon = timed ? Hourglass : BACKGROUND_ICONS[task.kind];
  const what = !timed ? t.running[task.kind] : left > 0 ? t.timed(countdown(left)) : t.due;
  const since = t.since(when(task.seenAt));
  const after = bot.agent === "claude" ? `${since} · ${t.whenDone(bot.name)}` : since;
  const then = timed ? t.goesOn(bot.name) : after;
  return (
    <li className="flex animate-rise pr-4 @md/chat:pr-14 @3xl/chat:pr-32">
      {/* Said once: the seconds that pass are for the eye, not read out one by one. */}
      <div
        role="status"
        aria-label={`${timed ? t.due : what}. ${then}`}
        title={task.description || undefined}
        className="flex w-fit items-center gap-2 rounded-bubble bg-bubble py-1.5 pr-4 pl-2 text-muted text-sm"
      >
        <BotAvatar color={bot.color} botId={bot.id} size={24} mood={moodOf(bot)} />
        <span aria-hidden className="flex min-w-0 flex-wrap items-center gap-x-2">
          <span className="flex items-center gap-1.5 text-ink-soft tabular-nums">
            <Icon size={13} className="shrink-0" />
            {what}
          </span>
          <span className="text-xs">{then}</span>
        </span>
      </div>
    </li>
  );
}
