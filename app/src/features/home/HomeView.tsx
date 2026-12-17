// The home (spec 15.1), where the app opens: what waits for the owner in
// every crew on top, answered right here; who works and who replied; what
// the crews did today; then the crews and the assistants (spec 46.5).

import { CheckCheck, Hand, Plus } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import { crewList } from "../../store/app";
import { assistantList } from "../../store/assistants";
import { useApp } from "../../store/context";
import { openQuestions } from "../../store/questions";
import { unseenFailures } from "../../store/seen";
import { Button } from "../../ui/Button";
import { LoadError } from "../../ui/LoadError";
import { AssistantCard } from "../assistants/AssistantsView";
import { MainHome } from "../assistants/MainHome";
import { CARDS } from "../crews/CrewBots";
import { CrewCard } from "../crews/CrewCard";
import { CrewDialog } from "../crews/CrewDialog";
import { orderedCrews } from "../crews/crewOrder";
import { useCrewOrder } from "../crews/useCrewOrder";
import { actionableDead } from "../messages/FailedDeliveries";
import { Shortcuts } from "../routines/Shortcuts";
import { BotLines, useUnread, useWorking } from "./BotLines";
import { KeyRequests } from "./KeyRequests";
import { NeedsYou } from "./NeedsYou";
import { signedOut, usePendingCards, usePendingCount } from "./pending";
import { Today } from "./Today";

export function HomeView() {
  const t = useT();
  const words = t.home;
  const { requests, keys, drop, error, retry } = usePendingCards();
  const failed = requests === null && error !== null;
  // Oldest first, like the requests they sit with.
  const questions = [...useApp(openQuestions)].reverse();
  const dead = useApp(useShallow(actionableDead));
  const out = useApp(useShallow(signedOut));
  const failures = useApp(useShallow(unseenFailures));
  const working = useWorking();
  const unread = useUnread();
  const markRead = useApp((state) => state.markRead);
  const crews = orderedCrews(useApp(useShallow(crewList)), useCrewOrder());
  const assistants = useApp(useShallow(assistantList));
  const [creating, setCreating] = useState(false);
  // The same number the Home button on the rail shows.
  const waiting = usePendingCount();

  return (
    <section aria-label={words.label} className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 px-5 pt-3.5 pb-2">
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold text-xl tracking-tight">{words.title}</h1>
          <p className="mt-0.5 text-muted text-sm">{words.summary(waiting, working.length)}</p>
        </div>
        <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
          {t.crews.newCrew}
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="stagger mx-auto flex max-w-3xl flex-col gap-8">
          <MainHome />
          <Shortcuts />
          <section aria-labelledby="home-needs-you">
            <h2
              id="home-needs-you"
              className="mb-3 flex items-center gap-1.5 font-semibold text-base"
            >
              {/* The title reads like the others; only its hand is colored. */}
              <Hand aria-hidden size={14} className="text-warn" />
              {words.needsYou}
            </h2>
            <KeyRequests />
            {failed && (
              <div className="mb-6">
                <LoadError title={words.needsYouFailed} error={error} onRetry={retry} />
              </div>
            )}
            {/* With the cards unread, what the store knows still shows. */}
            {(requests || failed) && (
              <NeedsYou
                requests={requests ?? []}
                questions={questions}
                keys={keys ?? []}
                dead={dead}
                signedOut={out}
                failures={failures}
                partial={failed}
                onAnswered={drop}
              />
            )}
          </section>
          {working.length > 0 && (
            <Part id="home-working" title={words.working}>
              <BotLines bots={working} time="since" />
            </Part>
          )}
          {unread.length > 0 && (
            <Part
              id="home-replies"
              title={words.replies}
              action={
                <Button
                  variant="ghost"
                  size="sm"
                  icon={CheckCheck}
                  onClick={() => markRead(unread.map((bot) => bot.id))}
                >
                  {words.allRead}
                </Button>
              }
            >
              <BotLines bots={unread} time="reply" />
            </Part>
          )}
          <Part id="home-today" title={words.today.title}>
            <Today />
          </Part>
          <Part id="home-crews" title={words.crews}>
            <ul className={CARDS}>
              {crews.map((crew) => (
                <CrewCard key={crew.id} crew={crew} />
              ))}
            </ul>
          </Part>
          {assistants.length > 0 && (
            <Part id="home-assistants" title={t.assistants.title}>
              <ul className={CARDS}>
                {assistants.map((bot) => (
                  <AssistantCard key={bot.id} bot={bot} />
                ))}
              </ul>
            </Part>
          )}
        </div>
      </div>
      {creating && <CrewDialog onClose={() => setCreating(false)} />}
    </section>
  );
}

/** A part of the home under its title, with what can be done to all of it. */
function Part({
  id,
  title,
  action,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="mb-3 flex min-h-7 items-center justify-between gap-3">
        <h2 id={id} className="font-semibold text-base">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
