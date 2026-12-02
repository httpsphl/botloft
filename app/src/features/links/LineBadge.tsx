// The pieces of a line on the Connections map (spec 10.4): the arrow at an
// end that is reached, and the badge in its middle with what goes through.

import { FileText, MessageCircle } from "lucide-react";
import { useT } from "../../i18n";
import { agentLinksOf, kindsOf, type Pair, type Places, wholeOf } from "./graph";
import type { Point } from "./layout";

export function Arrow({ id, className }: { id: string; className: string }) {
  return (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="8"
      refY="5"
      markerWidth="7"
      markerHeight="7"
      orient="auto-start-reverse"
    >
      <path d="M0 0L10 5L0 10z" className={className} />
    </marker>
  );
}

/** What a line lets through, in its middle: talking, files, or agents only. */
export function LineBadge({
  pair,
  places,
  at,
  label,
  on,
  onChoose,
}: {
  pair: Pair;
  places: Places;
  at: Point;
  label: string;
  on: boolean;
  onChoose(on: boolean): void;
}) {
  const words = useT().links;
  const kinds = kindsOf([...pair.ab, ...pair.ba]);
  const whole = wholeOf(pair.ab, places) ?? wholeOf(pair.ba, places);
  // The agents linked alone: an assistant is a whole place.
  const agents = new Set(
    agentLinksOf([...pair.ab, ...pair.ba], places).flatMap((link) =>
      [link.from, link.to].flatMap((end) =>
        end.kind === "bot" && !places.assistants.has(places.bots[end.botId]?.crewId ?? "")
          ? [end.botId]
          : [],
      ),
    ),
  );
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      title={label}
      onClick={() => onChoose(!on)}
      className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border bg-panel px-2 py-0.5 text-xs transition-colors ${
        on ? "border-accent text-accent" : "border-line text-muted hover:text-ink"
      }`}
      style={{ left: at.x, top: at.y }}
    >
      {kinds.talk && <MessageCircle aria-hidden size={13} />}
      {kinds.read && <FileText aria-hidden size={13} />}
      {!whole && agents.size > 0 && <span>{words.agentsOnly(agents.size)}</span>}
    </button>
  );
}
