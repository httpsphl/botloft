// One line of the map in the panel (spec 10.4): each way between the two
// places, what the whole place may do there (one switch each, the same as
// the chat's "always") and since when, the links of single agents, and
// Unlink for all of it. An assistant (spec 46) is a whole place.

import { Unlink, X } from "lucide-react";
import { useId } from "react";
import { useT } from "../../i18n";
import { shortDate } from "../../lib/format";
import type { Crew, CrewLink } from "../../lib/protocol.gen";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Switch } from "../../ui/Switch";
import { notify } from "../../ui/toast";
import {
  agentLinksOf,
  type Kinds,
  kindsOf,
  NOTHING,
  type Pair,
  type Places,
  placeEnd,
  wholeOf,
} from "./graph";
import { endName, kindsText } from "./names";
import { PanelHead } from "./PanelHead";
import type { Links } from "./useLinks";

const KINDS = ["talk", "read", "edit"] as const;

export function PairPanel({
  pair,
  places,
  set,
  onBack,
}: {
  pair: Pair;
  places: Places;
  set: Links["set"];
  onBack(): void;
}) {
  const words = useT().links;
  const crewA = useApp((state) => state.crews[pair.a]);
  const crewB = useApp((state) => state.crews[pair.b]);
  if (!crewA || !crewB) {
    return null;
  }
  // The way that has links first: a crew just linked reads from where it left.
  const turned = pair.ab.length === 0 && pair.ba.length > 0;
  const [a, b] = turned ? [crewB, crewA] : [crewA, crewB];
  const [ab, ba] = turned ? [pair.ba, pair.ab] : [pair.ab, pair.ba];
  const unlink = async () => {
    let done = true;
    for (const link of [...ab, ...ba]) {
      done = (await set(link.from, link.to, NOTHING)) && done;
    }
    if (done) {
      notify(words.unlinked(a.name, b.name));
      onBack();
    }
  };
  return (
    <div className="flex flex-col gap-5">
      <PanelHead title={words.line(a.name, b.name)} onBack={onBack} />
      <Way from={a} to={b} links={ab} back={ba} places={places} set={set} />
      <Way from={b} to={a} links={ba} back={ab} places={places} set={set} />
      <div>
        <Button variant="ghost" icon={Unlink} onClick={() => void unlink()}>
          {words.unlink}
        </Button>
      </div>
    </div>
  );
}

function Way({
  from,
  to,
  links,
  back,
  places,
  set,
}: {
  from: Crew;
  to: Crew;
  links: CrewLink[];
  /** The links of the other way. */
  back: CrewLink[];
  places: Places;
  set: Links["set"];
}) {
  const words = useT().links;
  const head = useId();
  const whole = wholeOf(links, places);
  const kinds: Kinds = whole ? { talk: whole.talk, read: whole.read, edit: whole.edit } : NOTHING;
  const change = (kind: keyof Kinds, on: boolean) => {
    const next = { ...kinds, [kind]: on };
    // Changing the files reads them too; not reading them, nothing changes.
    if (kind === "edit" && on) {
      next.read = true;
    }
    if (kind === "read" && !on) {
      next.edit = false;
    }
    // The link there is changed as it is; a new one takes each place's end.
    void set(whole?.from ?? placeEnd(from.id, places), whole?.to ?? placeEnd(to.id, places), next);
  };
  // Only a crew has more agents for the link to count for.
  const crew = !places.assistants.has(from.id);
  return (
    <section aria-labelledby={head} className="flex flex-col gap-2.5">
      <div>
        <h3 id={head} className="font-medium text-sm">
          {words.way(from.name, to.name)}
        </h3>
        {whole && (
          <p className="mt-0.5 text-muted text-xs">
            {words.since(shortDate(whole.createdAt))}
            {crew && ` · ${words.whole(from.name)}`}
          </p>
        )}
      </div>
      {KINDS.map((kind) => (
        <KindSwitch
          key={kind}
          label={words.kinds[kind]}
          hint={words.hints[kind](to.name)}
          checked={kinds[kind]}
          onChange={(on) => change(kind, on)}
        />
      ))}
      {!kindsOf(links).talk && kindsOf(back).talk && (
        <p className="text-muted text-xs">{words.answers(from.name, to.name)}</p>
      )}
      <AgentLinks links={agentLinksOf(links, places)} set={set} />
    </section>
  );
}

function KindSwitch({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange(on: boolean): void;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        <span id={`${id}-label`} className="block text-sm">
          {label}
        </span>
        <span id={`${id}-hint`} className="block text-muted text-xs">
          {hint}
        </span>
      </div>
      <Switch
        checked={checked}
        labelledBy={`${id}-label`}
        describedBy={`${id}-hint`}
        onChange={onChange}
        className="mt-0.5"
      />
    </div>
  );
}

/** The links of single agents one way, each with its X. */
function AgentLinks({ links, set }: { links: CrewLink[]; set: Links["set"] }) {
  const words = useT().links;
  const crews = useApp((state) => state.crews);
  const bots = useApp((state) => state.bots);
  if (links.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-muted text-xs">{words.agentLinks}</span>
      <ul className="flex flex-col gap-1.5">
        {links.map((link) => {
          const what = words.way(
            endName(link.from, crews, bots, words),
            endName(link.to, crews, bots, words),
          );
          return (
            <li
              key={link.id}
              className="flex items-start gap-2 rounded-xl bg-bubble py-2 pr-1.5 pl-3"
            >
              <span className="min-w-0 flex-1 text-xs">
                <span className="block">{what}</span>
                <span className="block text-muted">
                  {kindsText(link, words)} · {words.since(shortDate(link.createdAt))}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                label={words.agentLinkRemove(what)}
                onClick={() => void set(link.from, link.to, NOTHING)}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
