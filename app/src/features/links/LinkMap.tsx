// The map of the Connections page (spec 10.4): every crew as a block around
// an ellipse and one line for each pair with a link, with an arrow at each
// end some link reaches. A line drawn only by agents' own links is dashed.
// The badge in the middle of a line and every block are buttons: choosing
// one shows it in the panel beside. Dragging from a block to another links
// them.

import { useRef } from "react";
import { useT } from "../../i18n";
import type { Crew, CrewId } from "../../lib/protocol.gen";
import { CrewMark } from "../crews/CrewMark";
import { type Chosen, type Pair, wholeOf } from "./graph";
import { Arrow, LineBadge } from "./LineBadge";
import { lineEnds, middle, NODE_H, NODE_W, type Point, place } from "./layout";
import { useDragLink } from "./useDragLink";
import { useFit } from "./useFit";

export function LinkMap({
  crews,
  counts,
  pairs,
  chosen,
  onChoose,
  onLink,
}: {
  /** In the owner's order. */
  crews: Crew[];
  /** How many agents each crew has. */
  counts: Record<CrewId, number>;
  pairs: Pair[];
  chosen: Chosen;
  onChoose(chosen: Chosen): void;
  /** A block was dragged onto another. */
  onLink(from: CrewId, to: CrewId): void;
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
  const map = useRef<HTMLElement>(null);
  const drag = useDragLink({
    toMap: (x, y) => {
      const box = map.current?.getBoundingClientRect();
      return box ? { x: (x - box.left) / fit.scale, y: (y - box.top) / fit.scale } : null;
    },
    onLink,
  });
  const from = drag.dragging ? at.get(drag.dragging.from) : undefined;
  const pointer = drag.dragging?.at;

  return (
    <div ref={fit.ref} className="flex min-h-0 min-w-0 flex-1 overflow-auto p-4">
      <div
        className="relative m-auto shrink-0"
        style={{ width: placed.width * fit.scale, height: placed.height * fit.scale }}
      >
        <section
          ref={map}
          aria-label={words.map}
          className={`absolute top-0 left-0 origin-top-left ${drag.dragging ? "select-none" : ""}`}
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
            {from && pointer && (
              <line
                x1={from.x}
                y1={from.y}
                x2={pointer.x}
                y2={pointer.y}
                strokeWidth={2}
                strokeDasharray="4 4"
                markerEnd="url(#links-arrow-chosen)"
                className="stroke-accent"
              />
            )}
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
            const over = drag.dragging?.over === crew.id;
            return center ? (
              <button
                key={crew.id}
                type="button"
                aria-pressed={on}
                {...drag.handlers(crew.id)}
                onClick={(event) => {
                  // The end of a drag is not a choice; a key press always is.
                  if (event.detail === 0 || !drag.wasDrag()) {
                    onChoose(on ? null : { kind: "crew", crewId: crew.id });
                  }
                }}
                className={`absolute flex touch-none items-center gap-2.5 rounded-xl border bg-panel px-3 text-left transition-colors ${
                  on || over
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
