// Turning off an engine that agents run on (spec 30.6): they can all go on
// with another one that is on, or stay where they are. The change of engine
// is each agent's own (`bots.setAgent`, 30.5), so one that is working now
// stays, and the owner is told who.

import { useState } from "react";
import { useT } from "../../i18n";
import type { AgentKind } from "../../lib/protocol.gen";
import { useApi, useApp, useAppStore } from "../../store/context";
import { Choices } from "../../ui/Choices";
import { Confirm } from "../../ui/Confirm";
import { notify, notifyError } from "../../ui/toast";
import { COMPANY } from "./company";
import { needsHelp } from "./engineFacts";
import { agentsOn, useEngineCheck } from "./useEngineCheck";

/** How many agents the question names. */
const NAMED = 4;

export function EngineOff({
  engine,
  others,
  onOff,
  onClose,
}: {
  engine: AgentKind;
  /** The other engines that are on: at least one. */
  others: AgentKind[];
  onOff(): void;
  onClose(): void;
}) {
  const t = useT();
  const o = t.engines.off;
  const names = t.bots.dialog.agent.engine;
  const api = useApi();
  const store = useAppStore();
  const bots = useApp((state) => state.bots);
  // Read once: the list must not empty itself while they move.
  const [agents] = useState(() => agentsOn(store.getState(), engine));
  const [to, setTo] = useState<AgentKind | "keep">(others[0] ?? "keep");

  const confirm = async () => {
    if (to === "keep") {
      onOff();
      return;
    }
    const stayed: string[] = [];
    for (const { id, name } of agents) {
      try {
        store.getState().putBot(await api.call("bots.setAgent", { botId: id, agent: to }));
      } catch {
        // Working now, most of the time: it stays, and the owner is told.
        stayed.push(name);
      }
    }
    onOff();
    if (stayed.length < agents.length) {
      notify(o.moved(agents.length - stayed.length, names[to]));
    }
    if (stayed.length > 0) {
      notifyError(o.stayed(stayed.join(", "), names[engine]));
    }
  };

  const listed = agents.slice(0, NAMED).map((bot) => bots[bot.id]?.name ?? bot.name);
  const more = agents.length - listed.length;
  return (
    <Confirm
      title={o.title(names[engine])}
      confirmLabel={o.confirm}
      variant="primary"
      onConfirm={confirm}
      onClose={onClose}
    >
      <p>
        {o.body(agents.length, names[engine])} {listed.join(", ")}
        {more > 0 && ` ${o.others(more)}`}
      </p>
      <p className="mt-4 mb-2 font-medium text-ink">{o.question}</p>
      <Choices<AgentKind | "keep">
        label={o.question}
        value={to}
        options={[
          ...others.map((kind) => ({ value: kind, label: o.move(names[kind]) })),
          { value: "keep", label: o.keep },
        ]}
        onChange={setTo}
      />
      <p className="mt-2 text-xs">
        {to === "keep"
          ? o.keepNote(names[engine])
          : `${o.moveNote(names[to])} ${t.bots.dialog.agent.goesTo(COMPANY[to])}`}
      </p>
      {to !== "keep" && <NotReady engine={to} />}
    </Confirm>
  );
}

function NotReady({ engine }: { engine: AgentKind }) {
  const t = useT();
  const { stage } = useEngineCheck(engine);
  if (!needsHelp(stage)) {
    return null;
  }
  return (
    <p className="mt-2 text-warn text-xs">
      {t.engines.off.notReady(t.bots.dialog.agent.engine[engine])}
    </p>
  );
}
