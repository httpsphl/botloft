// The Routines tab (spec 28.17): what runs next, then each agent's routines
// in the order of the chats, each with its switch, as the app's Routines
// page shows them. A tap opens the routine's sheet.

import { AlarmClock } from "lucide-react";
import { useEffect, useState } from "react";
import { nextText } from "../features/routines/describe";
import { useT } from "../i18n";
import type { PhoneRoutine } from "../lib/protocol.gen";
import { CloudKept } from "./CloudKept";
import { arranged } from "./chatOrder";
import { BotDot } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { RoutineSheet } from "./RoutineSheet";
import { CloudMark, PhoneSwitch, RunLine, useToggle, whenText } from "./routineParts";
import { Skeleton } from "./shell/Skeleton";

/** How many routines "Coming up" shows. */
const FIRST = 5;

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

export function RoutinesTab({ api, state }: { api: PhoneApi; state: PhoneState }) {
  const t = useT();
  const r = t.routines;
  const p = t.phoneRoutines;
  const [open, setOpen] = useState<string | null>(null);
  const { busy, toggle, saidOf } = useToggle(api);
  useEffect(() => {
    void api.askRoutines();
  }, [api]);

  // With the computer off, those in Claude's cloud still run (spec 54.8).
  const away = state.computer === "offline" || state.link === "offline";
  const kept = away && state.keptCloud.length > 0 && <CloudKept routines={state.keptCloud} />;
  if (!state.routinesLoaded) {
    if (kept) {
      return kept;
    }
    return <Skeleton label={p.loading} />;
  }
  if (state.routines.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
        <AlarmClock aria-hidden size={28} className="text-muted" />
        <p className="font-medium text-base">{r.page.emptyTitle}</p>
        <p className="text-muted text-sm">{p.empty}</p>
      </div>
    );
  }

  const lineOf = (botId: string) => state.chats.find((line) => line.botId === botId);
  const { maker, groups } = arranged(state.chats, state.marks, state.crewOrder);
  const agents = [...maker, ...groups.flatMap((group) => group.lines)].map((line) => line.botId);
  const rank = (botId: string) => {
    const index = agents.indexOf(botId);
    return index < 0 ? agents.length : index;
  };
  const byAgent = new Map<string, PhoneRoutine[]>();
  for (const routine of [...state.routines].sort((a, b) => rank(a.botId) - rank(b.botId))) {
    byAgent.set(routine.botId, [...(byAgent.get(routine.botId) ?? []), routine]);
  }
  // Signals wait for an agent, so they have no time to come up.
  const upcoming = state.routines
    .filter((one) => one.enabled && one.nextRunAt !== null && one.schedule.kind !== "signal")
    .sort((a, b) => (a.nextRunAt ?? 0) - (b.nextRunAt ?? 0))
    .slice(0, FIRST);
  const opened = state.routines.find((one) => one.id === open);

  return (
    <div className="flex flex-col gap-6 pb-4">
      {kept}
      {upcoming.length > 0 && (
        <section aria-labelledby="phone-upcoming" className="flex flex-col gap-1">
          <h2 id="phone-upcoming" className="font-semibold text-base">
            {r.page.upcoming}
          </h2>
          <ul className="flex flex-col">
            {upcoming.map((routine) => {
              const line = lineOf(routine.botId);
              const next = capitalize(nextText(routine.nextRunAt ?? 0, routine.timezone, r));
              return (
                <li key={routine.id}>
                  <button
                    type="button"
                    onClick={() => setOpen(routine.id)}
                    className="-mx-2 flex min-h-12 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-1.5 text-left active:bg-sunken"
                  >
                    <BotDot botId={routine.botId} color={line?.color ?? ""} size={28} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-medium">{routine.name}</span>
                      <span className="truncate text-muted text-sm">
                        {line ? `${line.name} · ${next}` : next}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {[...byAgent].map(([botId, routines]) => {
        const line = lineOf(botId);
        const name = line?.name ?? "";
        return (
          <section key={botId} aria-label={r.page.of(name)} className="flex flex-col gap-2">
            <h2 className="flex items-center gap-2 font-semibold text-base">
              <BotDot botId={botId} color={line?.color ?? ""} size={24} />
              {name}
            </h2>
            <ul className="flex flex-col gap-2">
              {routines.map((routine) => (
                <li key={routine.id} className="flex flex-col rounded-2xl bg-bubble py-1 pr-1 pl-3">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setOpen(routine.id)}
                      className="flex min-h-12 min-w-0 flex-1 flex-col items-start py-1.5 text-left"
                    >
                      <span
                        className={`w-full truncate font-medium ${routine.enabled ? "text-ink" : "text-muted"}`}
                      >
                        {routine.name}
                      </span>
                      <span className="text-ink-soft text-sm">{whenText(routine, r)}</span>
                      {routine.cloudUrl && <CloudMark />}
                      {routine.lastRun && (
                        <RunLine
                          run={routine.lastRun}
                          words={r.last}
                          failed={
                            routine.failStreak >= 2
                              ? r.last.failedRow(routine.failStreak)
                              : r.last.failed
                          }
                          className="mt-0.5 text-xs"
                        />
                      )}
                    </button>
                    <PhoneSwitch
                      checked={routine.enabled}
                      label={r.toggle(routine.name)}
                      disabled={busy === routine.id}
                      onChange={(on) => void toggle(routine, on)}
                    />
                  </div>
                  {saidOf(routine.id) && (
                    <p role="alert" className="pr-2 pb-2 text-danger text-sm">
                      {saidOf(routine.id)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {opened && (
        <RoutineSheet api={api} state={state} routine={opened} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
