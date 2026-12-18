import { Clock, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { when } from "../../lib/format";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { activityOf } from "../../store/app";
import { isMain } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { MainBadge } from "../assistants/MainBadge";
import { BotStateBadge, stateView } from "../bots/BotStateBadge";
import { ChiefBadge, isChief } from "../bots/ChiefBadge";
import { ListAvatar } from "../bots/ListAvatar";
import { AgencyInvite } from "../catalog/AgencyInvite";

/** The crew's bots as soft gray cards, like the chat's balloons; a card opens the bot. */
export function CrewBots({ crew, bots, onNewBot }: { crew: Crew; bots: Bot[]; onNewBot(): void }) {
  const t = useT();
  // The Bot agency is on the page for a crew with only its chief, or nobody
  // (spec 26.5). Decided when the crew opens and kept while it is open, so
  // the owner can add several bots and see each one join.
  const wanted = bots.length <= 1 && crew.archivedAt === null;
  const [invited, setInvited] = useState({ crew: crew.id, show: wanted });
  let invite = invited.show;
  if (invited.crew !== crew.id) {
    invite = wanted;
    setInvited({ crew: crew.id, show: wanted });
  }
  return (
    <>
      {bots.length === 0 ? (
        <div className="rounded-2xl border border-line border-dashed px-6 py-10 text-center">
          <p className="font-medium">{t.crews.bots.empty(crew.name)}</p>
          <p className="mt-1 text-muted text-sm">{t.crews.bots.emptyHint}</p>
          <Button className="mt-4" variant="primary" icon={Plus} onClick={onNewBot}>
            {t.crews.newBot}
          </Button>
        </div>
      ) : (
        <BotCards crew={crew} bots={bots} />
      )}
      {invite && <AgencyInvite crew={crew} />}
    </>
  );
}

/** The grid the cards sit in. */
export const CARDS = "stagger grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3";

function BotCards({ crew, bots }: { crew: Crew; bots: Bot[] }) {
  return (
    <ul className={CARDS}>
      {bots.map((bot) => (
        <BotCard key={bot.id} bot={bot} crew={crew} />
      ))}
    </ul>
  );
}

/** One agent's card: a click opens its chat. */
export function BotCard({ bot, crew }: { bot: Bot; crew: Crew }) {
  const t = useT();
  const main = useApp((state) => isMain(state, bot));
  const selectBot = useApp((state) => state.selectBot);
  return (
    <li>
      <button
        type="button"
        onClick={() => selectBot(bot.id)}
        className="group flex h-full w-full flex-col overflow-hidden rounded-2xl bg-bubble text-left card-lift"
      >
        {/* The mascot big on a plain block: it is the color of the card. */}
        <div className="grid h-29 w-full shrink-0 place-items-center bg-plate transition-colors group-hover:bg-hover">
          <ListAvatar bot={bot} crewPaused={crew.paused} size={88} badge={false} />
        </div>
        <div className="flex w-full min-w-0 flex-1 flex-col gap-2.5 px-4 pt-3 pb-4">
          <div>
            <p className="flex items-center gap-1.5">
              <span className="min-w-0 break-words font-semibold text-base">{bot.name}</span>
              {isChief(bot, crew) && <ChiefBadge crew={crew} compact />}
              {main && <MainBadge compact />}
            </p>
            <p className="truncate text-muted text-xs">@{bot.handle}</p>
          </div>
          <p className="line-clamp-2 min-h-10 text-ink-soft text-sm">
            {bot.role || t.crews.bots.noRole}
          </p>
          {/* At the foot of the card, however long the role above. */}
          <div className="mt-auto">
            <BotStateBadge bot={bot} crewPaused={crew.paused} />
            {!stateView(bot, crew.paused, t).icon && <LastActive bot={bot} />}
          </div>
        </div>
      </button>
    </li>
  );
}

/** Where a busy bot shows its state, a free one says when it last did something. */
function LastActive({ bot }: { bot: Bot }) {
  const t = useT().crews.bots;
  const activity = useApp((state) => activityOf(state, bot.id));
  return (
    <p className="flex items-center gap-1 text-muted text-sm">
      <Clock aria-hidden size={13} className="shrink-0" />
      {activity ? t.lastActive(when(activity.at)) : t.nothingYet}
    </p>
  );
}
