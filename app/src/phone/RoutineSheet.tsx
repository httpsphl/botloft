// One routine on the phone (spec 28.17): whose it is and when it runs, its
// switch, "Run now", what it asks and its last runs. An agent's wait has no
// "Run now": it runs when what it waits for happens.

import { Play } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { PhoneRoutine, PhoneRoutineDetail } from "../lib/protocol.gen";
import { BotDot, PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { FollowLink, PhoneSwitch, RunLine, useToggle, whenText } from "./routineParts";
import { Sheet } from "./shell/Sheet";
import { Skeleton } from "./shell/Skeleton";

export function RoutineSheet({
  api,
  state,
  routine,
  onClose,
}: {
  api: PhoneApi;
  state: PhoneState;
  routine: PhoneRoutine;
  onClose(): void;
}) {
  const t = useT();
  const r = t.routines;
  const p = t.phoneRoutines;
  const line = state.chats.find((one) => one.botId === routine.botId);
  const name = line?.name ?? "";
  const [detail, setDetail] = useState<PhoneRoutineDetail | null | "loading">("loading");
  const { busy, toggle, saidOf } = useToggle(api);
  const run = state.runs[routine.id];
  const wait = routine.schedule.kind === "wait";

  const load = (quiet: boolean) => {
    if (!quiet) {
      setDetail("loading");
    }
    void api.routineDetail(routine.id).then((found) => {
      if (found || !quiet) {
        setDetail(found);
      }
    });
  };
  // Again, quietly, each time it ran: its last runs changed.
  const ran = routine.lastRun ? `${routine.lastRun.id}:${routine.lastRun.status}` : "";
  const loaded = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, then each run
  useEffect(() => {
    load(loaded.current);
    loaded.current = true;
  }, [ran]);

  let body: ReactNode;
  if (detail === "loading") {
    body = <Skeleton label={p.loading} />;
  } else if (detail === null) {
    body = (
      <div className="flex flex-col gap-3">
        <p role="alert" className="text-danger text-sm">
          {p.loadFailed}
        </p>
        <PhoneButton onClick={() => load(false)}>{p.retry}</PhoneButton>
      </div>
    );
  } else {
    body = (
      <>
        <section className="flex flex-col gap-1">
          <h3 className="font-semibold">{p.asks}</h3>
          <p className="whitespace-pre-wrap break-words text-ink-soft text-sm">{detail.prompt}</p>
          {detail.cut && <p className="text-muted text-xs">{p.cut}</p>}
        </section>
        <section className="flex flex-col gap-1">
          <h3 className="font-semibold">{p.lastRuns}</h3>
          {detail.runs.length === 0 ? (
            <p className="text-muted text-sm">{r.runs.empty}</p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {detail.runs.map((one) => (
                <li key={one.id} className="flex items-center justify-between gap-3 text-sm">
                  <RunLine run={one} words={r.runs} className="min-w-0" />
                  <time className="flex-none text-muted text-xs">{when(one.scheduledFor)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    );
  }

  return (
    <Sheet title={routine.name} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-1">
          <div className="flex items-center gap-3">
            <BotDot botId={routine.botId} color={line?.color ?? ""} size={32} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-muted text-sm">{p.of(name)}</span>
              <span className="text-ink-soft text-sm">{whenText(routine, r)}</span>
            </span>
            <PhoneSwitch
              checked={routine.enabled}
              label={r.toggle(routine.name)}
              disabled={busy === routine.id}
              onChange={(on) => void toggle(routine, on)}
            />
          </div>
          {saidOf(routine.id) && (
            <p role="alert" className="text-danger text-sm">
              {saidOf(routine.id)}
            </p>
          )}
        </section>
        {routine.cloudUrl ? (
          <div className="flex flex-col gap-2">
            <p className="text-ink-soft text-sm">{t.cloudRoutines.phone.runsThere}</p>
            <FollowLink url={routine.cloudUrl} />
            <p className="text-muted text-xs">{t.cloudRoutines.phone.followHint}</p>
          </div>
        ) : wait ? (
          <p className="text-muted text-sm">{p.waits}</p>
        ) : (
          <div className="flex flex-col gap-1">
            <PhoneButton
              look="primary"
              disabled={run === "running"}
              onClick={() => void api.runShortcut(routine.id)}
            >
              <span className="inline-flex items-center gap-2">
                <Play aria-hidden size={16} />
                {r.runNow}
              </span>
            </PhoneButton>
            {run && (
              <p role="status" className="text-ink-soft text-sm">
                {run === "running"
                  ? t.phone.home.running
                  : run === "started"
                    ? r.shortcuts.started(name, routine.name)
                    : r.shortcuts.failed}
              </p>
            )}
          </div>
        )}
        {body}
      </div>
    </Sheet>
  );
}
