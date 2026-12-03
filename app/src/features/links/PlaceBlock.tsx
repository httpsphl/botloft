// One place on the Connections map (spec 10.4): a crew as a block with its
// mark, name and how many agents, or an assistant (spec 46) as a round pill
// with its mascot. Both are buttons that choose the place, and both take
// part in dragging a link from one place to another.

import type { PointerEvent as ReactPointerEvent } from "react";
import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { BotAvatar } from "../bots/BotAvatar";
import { CrewMark } from "../crews/CrewMark";
import { NODE_H, NODE_W, type Point } from "./layout";

export interface DragHandlers {
  onPointerDown(event: ReactPointerEvent<HTMLElement>): void;
  onPointerEnter(): void;
  onPointerLeave(): void;
}

export function PlaceBlock({
  crew,
  assistant,
  count,
  center,
  on,
  over,
  drag,
  onChoose,
}: {
  crew: Crew;
  /** The place is this assistant, alone in `crew`. */
  assistant?: Bot | undefined;
  /** How many agents the crew has. */
  count: number;
  center: Point;
  on: boolean;
  /** A link being dragged would end here. */
  over: boolean;
  drag: DragHandlers;
  onChoose(byKey: boolean): void;
}) {
  const t = useT();
  const words = t.links;
  return (
    <button
      type="button"
      aria-pressed={on}
      {...drag}
      // A click with no pointer behind it (`detail` 0) is a key press.
      onClick={(event) => onChoose(event.detail === 0)}
      className={`absolute flex touch-none items-center gap-2.5 border bg-panel px-3 text-left transition-colors ${
        assistant ? "rounded-full" : "rounded-xl"
      } ${on || over ? "border-accent ring-2 ring-accent/25" : "border-line hover:border-line-strong"}`}
      style={{
        left: center.x - NODE_W / 2,
        top: center.y - NODE_H / 2,
        width: NODE_W,
        height: NODE_H,
      }}
    >
      {assistant ? (
        <BotAvatar color={assistant.color} size={32} botId={assistant.id} still />
      ) : (
        <CrewMark crew={crew} size={32} />
      )}
      <span className="min-w-0">
        <span className="block truncate font-medium text-sm">
          {assistant ? assistant.name : crew.name}
        </span>
        <span className="block truncate text-muted text-xs">
          {assistant ? t.assistants.place : words.agents(count)}
        </span>
      </span>
    </button>
  );
}
