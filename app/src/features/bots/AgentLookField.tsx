// How an agent looks, in its dialog (spec 44): its toy as it will be, over
// the colors to pick from (its crew's logo colors first, spec 44.5), its
// shape, and what it wears: its crew's, or its own. The owner picks the
// shape (spec 44.2); a chief is the star in the crown while it leads.

import { Check, Pipette } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { NO_WEAR, wearOf } from "../../lib/mascot";
import { AVATAR_PALETTE, type BotShape, type Crew, type Wear } from "../../lib/protocol.gen";
import { BotAvatar } from "./BotAvatar";
import { ColorPicker } from "./ColorPicker";
import { MAKER_COLOR } from "./mascotMood";
import { ShapePicker } from "./ShapePicker";
import { WearPicker } from "./WearPicker";

/** The preview before a color is picked: the daemon gives one when it is not. */
export const UNSET_COLOR = "#8a8a84";

export function AgentLookField({
  color,
  onColor,
  editing,
  botId,
  shape,
  onShape,
  crew,
  wear,
  onWear,
  alone = false,
  newChief = false,
  spark = false,
}: {
  color: string | undefined;
  onColor(color: string): void;
  editing: boolean;
  /** The agent being edited, to know whether it leads its crew. */
  botId: string | undefined;
  /** The shape picked; a chief shows the star whatever it is. */
  shape: BotShape;
  onShape(shape: BotShape): void;
  crew: Pick<Crew, "leadBotId" | "wear" | "logo"> | undefined;
  /** Its own wear; `null` wears its crew's. */
  wear: Wear | null;
  onWear(wear: Wear | null): void;
  /** An assistant, with no crew to dress like (spec 46.5). */
  alone?: boolean;
  /** A new agent made as the crew's chief: the star in the crown already. */
  newChief?: boolean;
  /** The main assistant, who may wear Botloft's own spark (spec 49.1). */
  spark?: boolean;
}) {
  const t = useT();
  const words = t.bots.wear;
  const logoColors = (crew?.logo?.palette ?? []).filter(
    (swatch) => !(AVATAR_PALETTE as readonly string[]).includes(swatch),
  );
  // The spark is a toy of its own: white, with no shape or wear to pick.
  const sparkOn = spark && color?.toUpperCase() === MAKER_COLOR;
  const picked = sparkOn ? MAKER_COLOR : color;
  const custom =
    color !== undefined &&
    !sparkOn &&
    !(AVATAR_PALETTE as readonly string[]).includes(color) &&
    !logoColors.includes(color);
  const [picking, setPicking] = useState(custom);
  const chief = newChief || (Boolean(botId) && crew?.leadBotId === botId);
  const own = wearOf({ id: botId ?? "", wear }, crew);
  const worn: Wear = chief ? { ...own, hat: "crown" } : own;
  const look = { shape: chief ? "star" : shape, wear: worn } as const;
  const swatch = (option: string) => (
    <button
      key={option}
      type="button"
      aria-label={option === MAKER_COLOR ? t.bots.dialog.spark : t.bots.dialog.swatch(option)}
      aria-pressed={picked === option}
      onClick={() => onColor(option)}
      className={`relative rounded-lg p-0.5 ${picked === option ? "ring-2 ring-accent" : ""}`}
    >
      <BotAvatar color={option} size={26} shape={look.shape} wear={NO_WEAR} />
      {picked === option && option !== MAKER_COLOR && (
        <Check aria-hidden size={12} className="absolute right-0 bottom-0 text-white" />
      )}
    </button>
  );
  return (
    <>
      <fieldset className="flex flex-col items-center gap-3 pt-1">
        <legend className="sr-only">{t.bots.dialog.color}</legend>
        <span key={color ?? "unset"} className="animate-pop">
          <BotAvatar color={color ?? UNSET_COLOR} size={72} mood="awake" {...look} />
        </span>
        {logoColors.length > 0 && (
          <div className="flex flex-col items-center gap-1">
            <span className="text-muted text-xs">{t.bots.dialog.logoColors}</span>
            <div className="flex flex-wrap justify-center gap-1.5">{logoColors.map(swatch)}</div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          {spark && swatch(MAKER_COLOR)}
          {AVATAR_PALETTE.map(swatch)}
          <button
            type="button"
            aria-label={t.bots.dialog.custom}
            title={t.bots.dialog.custom}
            aria-expanded={picking}
            aria-pressed={custom}
            onClick={() => setPicking(!picking)}
            className={`relative flex size-[30px] items-center justify-center rounded-lg ${
              custom
                ? "ring-2 ring-accent"
                : "border border-line-strong border-dashed text-muted hover:text-ink"
            }`}
          >
            {custom && color ? (
              <BotAvatar color={color} size={26} shape={look.shape} wear={NO_WEAR} />
            ) : (
              <Pipette aria-hidden size={14} />
            )}
          </button>
        </div>
        {picking && <ColorPicker value={color ?? AVATAR_PALETTE[0]} onChange={onColor} />}
        {!editing && color === undefined && (
          <p className="text-center text-muted text-xs">
            {alone ? t.assistants.colorUnset : t.bots.dialog.colorUnset}
          </p>
        )}
      </fieldset>
      {sparkOn ? (
        <p className="text-center text-muted text-xs">{t.bots.dialog.sparkNote}</p>
      ) : chief ? (
        <p className="text-center text-muted text-xs">{words.chiefStar}</p>
      ) : (
        <div className="flex flex-col items-center gap-1.5">
          <ShapePicker value={shape} color={color ?? UNSET_COLOR} onChange={onShape} />
          <p className="text-center text-muted text-xs">{words.shapeNote}</p>
        </div>
      )}
      <fieldset className="flex flex-col gap-2" hidden={sparkOn}>
        <legend className="mb-1 font-medium text-sm">{words.title}</legend>
        {/* An assistant has no crew to dress like (spec 46.5): its own only. */}
        {!alone && (
          <div className="flex gap-1.5">
            {[
              { own: false, label: words.sameAsCrew },
              { own: true, label: words.own },
            ].map((option) => (
              <button
                key={option.label}
                type="button"
                aria-pressed={(wear !== null) === option.own}
                onClick={() => onWear(option.own ? (wear ?? crew?.wear ?? NO_WEAR) : null)}
                className={`rounded-lg border px-2.5 py-1 text-xs ${
                  (wear !== null) === option.own
                    ? "border-ink bg-ink text-canvas"
                    : "border-line-strong text-ink-soft hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        {(alone || wear !== null) && <WearPicker value={wear ?? NO_WEAR} onChange={onWear} />}
        {chief && <p className="text-muted text-xs">{words.chiefCrown}</p>}
      </fieldset>
    </>
  );
}
