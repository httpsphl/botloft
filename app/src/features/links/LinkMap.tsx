// The map of the Connections page (spec 10.4): every crew as a block around
// an ellipse and one line for each pair with a link, with an arrow at each
// end some link reaches. A line drawn only by agents' own links is dashed.
// The badge in the middle of a line and every block are buttons: choosing
// one shows it in the panel beside.

import { FileText, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { Crew, CrewId } from "../../lib/protocol.gen";
import { CrewMark } from "../crews/CrewMark";
import { type Chosen, kindsOf, type Pair, wholeOf } from "./graph";
import { lineEnds, middle, NODE_H, NODE_W, type Point, place } from "./layout";

/** The smallest the map shrinks to before it scrolls instead. */
const MIN_SCALE = 0.6;

function useFit(width: number, height: number) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!node) {
      return;
    }
    const measure = () => setRoom({ w: node.clientWidth, h: node.clientHeight });
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  const fits = room.w === 0 || width === 0;
  const scale = fits
    ? 1
    : Math.max(MIN_SCALE, Math.min(1, (room.w - 32) / width, (room.h - 32) / height));
  return { ref: setNode, scale };
}

export function LinkMap({
  crews,
  counts,
  pairs,
  chosen,
  onChoose,
}: {
  /** In the owner's order. */
  crews: Crew[];
  /** How many agents each crew has. */
  counts: Record<CrewId, number>;
  pairs: Pair[];
  chosen: Chosen;
  onChoose(chosen: Chosen): void;
}) {
  const words = useT().links;
  const placed = place(crews.length);
  const at = new Map<CrewId, Point>();
  crews.forEach((crew, i) => {
    const center = placed.centers[i];
    if (center) {
      at.set(crew.id, center);
    }
  });
  const names = new Map(crews.map((crew) => [crew.id, crew.name]));
  const fit = useFit(placed.width, placed.height);
  return (
    <div ref={fit.ref} className="flex min-h-0 min-w-0 flex-1 overflow-auto p-4">
      <div
        className="relative m-auto shrink-0"
        style={{ width: placed.width * fit.scale, height: placed.height * fit.scale }}
      >
        <section
          aria-label={words.map}
          className="absolute top-0 left-0 origin-top-left"
          style={{ width: placed.width, height: placed.height, transform: `scale(${fit.scale})` }}
        >
          <svg
            aria-hidden
            width={placed.width}
            height={placed.height}
            className="absolute inset-0 overflow-visible"
          >
            <defs>
              <Arrow id="links-arrow" className="fill-muted" />
              <Arrow id="links-arrow-chosen" className="fill-accent" />
            </defs>
            {pairs.map((pair) => {
              const a = at.get(pair.a);
              const b = at.get(pair.b);
              if (!a || !b) {
                return null;
              }
              const [start, end] = lineEnds(a, b);
              const on = chosen?.kind === "pair" && chosen.key === pair.key;
              const marker = on ? "url(#links-arrow-chosen)" : "url(#links-arrow)";
              const whole = wholeOf(pair.ab) ?? wholeOf(pair.ba);
              return (
                <line
                  key={pair.key}
                  x1={start.x}
                  y1={start.y}
                  x2={end.x}
                  y2={end.y}
                  strokeWidth={on ? 2.5 : 1.5}
                  strokeDasharray={whole ? undefined : "6 5"}
                  markerEnd={pair.ab.length > 0 ? marker : undefined}
                  markerStart={pair.ba.length > 0 ? marker : undefined}
                  className={`transition-colors ${on ? "stroke-accent" : "stroke-muted"}`}
                />
              );
            })}
          </svg>
          {pairs.map((pair) => {
            const a = at.get(pair.a);
            const b = at.get(pair.b);
            if (!a || !b) {
              return null;
            }
            return (
              <LineBadge
                key={pair.key}
                pair={pair}
                at={middle(a, b)}
                label={words.line(names.get(pair.a) ?? "", names.get(pair.b) ?? "")}
                on={chosen?.kind === "pair" && chosen.key === pair.key}
                onChoose={(on) => onChoose(on ? { kind: "pair", key: pair.key } : null)}
              />
            );
          })}
          {crews.map((crew) => {
            const center = at.get(crew.id);
            const on = chosen?.kind === "crew" && chosen.crewId === crew.id;
            return center ? (
              <button
                key={crew.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChoose(on ? null : { kind: "crew", crewId: crew.id })}
                className={`absolute flex items-center gap-2.5 rounded-xl border bg-panel px-3 text-left transition-colors ${
                  on
                    ? "border-accent ring-2 ring-accent/25"
                    : "border-line hover:border-line-strong"
                }`}
                style={{
                  left: center.x - NODE_W / 2,
                  top: center.y - NODE_H / 2,
                  width: NODE_W,
                  height: NODE_H,
                }}
              >
                <CrewMark crew={crew} size={32} />
                <span className="min-w-0">
                  <span className="block truncate font-medium text-sm">{crew.name}</span>
                  <span className="block text-muted text-xs">
                    {words.agents(counts[crew.id] ?? 0)}
                  </span>
                </span>
              </button>
            ) : null;
          })}
        </section>
      </div>
    </div>
  );
}

function Arrow({ id, className }: { id: string; className: string }) {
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
function LineBadge({
  pair,
  at,
  label,
  on,
  onChoose,
}: {
  pair: Pair;
  at: Point;
  label: string;
  on: boolean;
  onChoose(on: boolean): void;
}) {
  const words = useT().links;
  const kinds = kindsOf([...pair.ab, ...pair.ba]);
  const whole = wholeOf(pair.ab) ?? wholeOf(pair.ba);
  const agents = new Set(
    [...pair.ab, ...pair.ba].flatMap((link) =>
      [link.from, link.to].flatMap((end) => (end.kind === "bot" ? [end.botId] : [])),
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
