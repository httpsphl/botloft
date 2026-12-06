// The assistants' page (spec 46.5): their cards, a new one from scratch, and
// the roles of the Agency that make good assistants, each one click away.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { assistantList, mainAssistant } from "../../store/assistants";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { BotDialog } from "../bots/BotDialog";
import { AgencyGrid } from "../catalog/AgencyGrid";
import { BotAgencyDialog } from "../catalog/BotAgencyDialog";
import { BotCard, CARDS } from "../crews/CrewBots";
import { AssistantsMark } from "./AssistantsEntry";
import { MainInvite } from "./MainHome";

/** The roles of the Agency that make good assistants, shown first. */
export const PERSONAL_ROLES = [
  "personal-assistant",
  "travel-planner",
  "bills-assistant",
  "budget-planner",
  "goals-coach",
  "language-teacher",
  "health-records-organizer",
  "translator",
] as const;

export function AssistantsView() {
  const t = useT();
  const words = t.assistants;
  const bots = useApp(useShallow(assistantList));
  const noMain = useApp((state) => mainAssistant(state) === undefined);
  const [creating, setCreating] = useState(false);
  const [agency, setAgency] = useState(false);
  return (
    <section aria-label={words.title} className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex max-w-4xl flex-col gap-8 px-5 py-6">
        <header className="flex flex-wrap items-start gap-3">
          <AssistantsMark size={40} />
          <div className="min-w-0 flex-1">
            <h1 className="font-semibold text-xl">{words.title}</h1>
            <p className="text-muted text-sm">{words.intro}</p>
          </div>
          <Button variant="ghost" title={t.catalog.openHint} onClick={() => setAgency(true)}>
            {t.catalog.short}
          </Button>
          <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>
            {words.new}
          </Button>
        </header>
        {noMain && bots.length > 0 && <MainInvite />}
        {bots.length === 0 ? (
          <div className="rounded-2xl border border-line border-dashed px-6 py-10 text-center">
            <p className="font-medium">{words.page.empty}</p>
            <p className="mt-1 text-muted text-sm">{words.page.emptyBody}</p>
          </div>
        ) : (
          <ul className={CARDS}>
            {bots.map((bot) => (
              <AssistantCard key={bot.id} bot={bot} />
            ))}
          </ul>
        )}
        <section aria-label={words.page.roles} className="flex flex-col gap-3">
          <div>
            <h2 className="font-semibold text-base tracking-tight">{words.page.roles}</h2>
            <p className="mt-0.5 text-muted text-sm">{words.page.rolesBody}</p>
          </div>
          <AgencyGrid crew={null} featured={PERSONAL_ROLES} onSeeAll={() => setAgency(true)} />
        </section>
      </div>
      {creating && <BotDialog crewId={null} onClose={() => setCreating(false)} />}
      {agency && <BotAgencyDialog crew={null} onClose={() => setAgency(false)} />}
    </section>
  );
}

/** An assistant's card, with its own hidden crew. */
export function AssistantCard({ bot }: { bot: Bot }) {
  const crew = useApp((state) => state.crews[bot.crewId]);
  return crew ? <BotCard bot={bot} crew={crew} /> : null;
}
