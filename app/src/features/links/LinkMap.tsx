// The map of the Connections page (spec 10.4): every crew as a block around
// an ellipse, the assistants (spec 46) in a band under it, and one line for
// each pair with a link, with an arrow at each end some link reaches. A line
// drawn only by single agents' links is dashed. The badge in the middle of a
// line and every place are buttons: choosing one shows it in the panel
// beside. Dragging from a place to another links them.

import { useRef } from "react";
import { useT } from "../../i18n";
import type { CrewId } from "../../lib/protocol.gen";
import { type Chosen, type Pair, wholeOf } from "./graph";
import { Arrow, LineBadge } from "./LineBadge";
import { lineEnds, middle, type Point, placeAll } from "./layout";
import { PlaceBlock } from "./PlaceBlock";
import { useDragLink } from "./useDragLink";
import { useFit } from "./useFit";
import type { MapPlaces } from "./usePlaces";

export function LinkMap({
  places,
  counts,
  pairs,
  chosen,
  onChoose,
  onLink,
}: {
  places: MapPlaces;
  /** How many agents each crew has. */
  counts: Record<CrewId, number>;
  pairs: Pair[];
  chosen: Chosen;
  onChoose(chosen: Chosen): void;
  /** A place was dragged onto another. */
  onLink(from: CrewId, to: CrewId): void;
}) {
  const words = useT().links;
  const mapped = placeAll(places.crews.length, places.solo.length);
  const at = new Map<CrewId, Point>();
  const names = new Map<CrewId, string>();
  places.crews.forEach((crew, i) => {
    const center = mapped.crews[i];
    if (center) {
      at.set(crew.id, center);
      names.set(crew.id, crew.name);
    }
  });
  places.solo.forEach(({ crew, bot }, i) => {
    const center = mapped.solo[i];
    if (center) {
      at.set(crew.id, center);
      names.set(crew.id, bot.name);
    }
  });
  const fit = useFit(mapped.width, mapped.height);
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
  const block = (crewId: CrewId) => ({
    on: chosen?.kind === "crew" && chosen.crewId === crewId,
    over: drag.dragging?.over === crewId,
    drag: drag.handlers(crewId),
    // The end of a drag is not a choice; a key press always is.
    onChoose: (byKey: boolean) => {
      if (byKey || !drag.wasDrag()) {
        const on = chosen?.kind === "crew" && chosen.crewId === crewId;
        onChoose(on ? null : { kind: "crew", crewId });
      }
    },
  });

  return (
    <div ref={fit.ref} className="flex min-h-0 min-w-0 flex-1 overflow-auto p-4">
      <div
        className="relative m-auto shrink-0"
        style={{ width: mapped.width * fit.scale, height: mapped.height * fit.scale }}
      >
        <section
          ref={map}
          aria-label={words.map}
          className={`absolute top-0 left-0 origin-top-left ${drag.dragging ? "select-none" : ""}`}
          style={{ width: mapped.width, height: mapped.height, transform: `scale(${fit.scale})` }}
        >
          {mapped.band !== null && (
            <div
              aria-hidden
              className="absolute right-6 left-6 border-line border-t border-dashed"
              style={{ top: mapped.band }}
            >
              <span className="absolute top-1.5 left-0 text-muted text-xs">{words.assistants}</span>
            </div>
          )}
          <svg
            aria-hidden
            width={mapped.width}
            height={mapped.height}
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
              const whole = wholeOf(pair.ab, places) ?? wholeOf(pair.ba, places);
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
                places={places}
                at={middle(a, b)}
                label={words.line(names.get(pair.a) ?? "", names.get(pair.b) ?? "")}
                on={chosen?.kind === "pair" && chosen.key === pair.key}
                onChoose={(on) => onChoose(on ? { kind: "pair", key: pair.key } : null)}
              />
            );
          })}
          {places.crews.map((crew) => {
            const center = at.get(crew.id);
            return center ? (
              <PlaceBlock
                key={crew.id}
                crew={crew}
                count={counts[crew.id] ?? 0}
                center={center}
                {...block(crew.id)}
              />
            ) : null;
          })}
          {places.solo.map(({ crew, bot }) => {
            const center = at.get(crew.id);
            return center ? (
              <PlaceBlock
                key={crew.id}
                crew={crew}
                assistant={bot}
                count={1}
                center={center}
                {...block(crew.id)}
              />
            ) : null;
          })}
        </section>
      </div>
    </div>
  );
}
