// A bot's mascot (spec 44): its toy, in the shape of what it does, given by
// the daemon, wearing its own wear or its crew's; the chief is the star in
// the crown;
// the Maker as its white sparkle; any other mascot as the Botloft flame in
// toy form. It moves as toyClock.ts lets it, makes the faces of
// mascotLook.ts, shows what its bot is doing in a badge by its head
// (MascotBadge.tsx), pops in when its bot was just created, glances at the
// bot it talks to and tosses it an ember (useGlance.ts, toss.ts), and
// bounces as it catches one. `framed`, the mascot on the app icon's square,
// is still the flame (FlameAvatar.tsx) until Botloft's own mark changes.
// Without a mood it stays still, as in the chat history.

import { useRef } from "react";
import { leastUsedShape, NO_WEAR, shapeOf, wearOf } from "../../lib/mascot";
import type { BotId, BotShape, Wear } from "../../lib/protocol.gen";
import { useOptionalApp } from "../../store/context";
import { FlameAvatar } from "./FlameAvatar";
import { useFlame } from "./flame";
import { MascotBadge } from "./MascotBadge";
import { VIEW_BOX } from "./mascotArt";
import type { Doing, Face } from "./mascotLook";
import { useArrive } from "./mascotMoments";
import { MAKER_COLOR, type Mood } from "./mascotMood";
import { MakerToy } from "./toy/MakerToy";
import { ToyAvatar } from "./toy/ToyAvatar";
import { DEFAULT_FINISH } from "./toy/toyLook";
import { REACH, useGlance } from "./useGlance";

export { BOTLOFT_COLOR, CHEER_MS, MAKER_COLOR, type Mood, moodOf } from "./mascotMood";

/** The smallest mascot that shows its badge. */
const BADGE_FROM = 24;
/** Below this the plush does not show, so the toy is smooth and costs no baking (spec 44.2). */
const PLUSH_FROM = 24;

export function BotAvatar({
  color: chosen,
  size = 28,
  framed = false,
  mood,
  still = false,
  botId,
  arriving = false,
  starting = false,
  doing = null,
  face = null,
  maker: asked = false,
  scene: _scene = false,
  shape: givenShape,
  wear: givenWear,
}: {
  color: string;
  size?: number;
  framed?: boolean;
  mood?: Mood | undefined;
  /** Shows the mood without moving. */
  still?: boolean;
  /** Whose mascot this is: its shape and wear, and the bots it glances at. */
  botId?: BotId | undefined;
  /** Pops in: its bot was just created. */
  arriving?: boolean;
  /** Its bot is starting up: done, it does not cheer as for finished work. */
  starting?: boolean;
  /** What its bot is doing, as a badge by its head (mascotLook.ts). */
  doing?: Doing | null;
  /** The face on top of the mood (mascotLook.ts). */
  face?: Face | null;
  /** The Maker (spec 36.3). A white `color` is the Maker too. */
  maker?: boolean;
  /** The flame's Maker drew its flow behind it here; the sparkle needs none. */
  scene?: boolean;
  /** A shape in place of its bot's, as a dialog previews. */
  shape?: BotShape | undefined;
  /** A wear in place of its bot's, as a dialog previews. */
  wear?: Wear | undefined;
}) {
  const bot = useOptionalApp((state) => (botId ? state.bots[botId] : undefined), undefined);
  const crew = useOptionalApp((state) => (bot ? state.crews[bot.crewId] : undefined), undefined);
  const root = useRef<HTMLSpanElement>(null);
  const badge = useRef<SVGSVGElement>(null);
  const arrive = useArrive(arriving);
  const moving = Boolean(mood) && !still;
  const glance = useGlance(moving ? botId : undefined, root);
  // The badge's moving parts step with the flame's timer, which only they use here.
  useFlame(badge, mood === "working" && !still && Boolean(doing), 0);
  // The Maker's bot is white in the daemon (spec 36.3), so every place shows it as the Maker.
  const maker = asked || chosen.toUpperCase() === MAKER_COLOR;
  if (framed) {
    return <FlameAvatar color={chosen} size={size} framed maker={maker} mood={mood} still />;
  }
  const gaze = glance ? { x: glance.x / REACH.x, y: glance.y / REACH.y } : null;
  const common = { size, mood, still, starting, face };
  return (
    <span
      ref={root}
      aria-hidden
      className="toy-bot"
      data-bot={botId}
      data-color={maker ? MAKER_COLOR : chosen}
      data-arrive={(mood && arrive) || undefined}
      data-glance={glance ? `${glance.x} ${glance.y}` : undefined}
      style={{
        position: "relative",
        display: "inline-block",
        flexShrink: 0,
        width: size,
        height: size,
      }}
    >
      {maker ? (
        <MakerToy {...common} />
      ) : (
        <ToyAvatar
          {...common}
          color={chosen}
          shape={
            givenShape ?? (bot ? shapeOf(bot, crew) : botId ? leastUsedShape(botId, []) : "flame")
          }
          wear={givenWear ?? (bot ? wearOf(bot, crew) : NO_WEAR)}
          finish={size < PLUSH_FROM ? "smooth" : DEFAULT_FINISH}
          gaze={gaze}
        />
      )}
      {doing && size >= BADGE_FROM && (
        <svg
          ref={badge}
          aria-hidden
          viewBox={VIEW_BOX.join(" ")}
          width={size}
          height={size}
          style={{ position: "absolute", inset: 0, overflow: "visible", pointerEvents: "none" }}
        >
          <MascotBadge doing={doing} />
        </svg>
      )}
    </span>
  );
}
