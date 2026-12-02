// What a crew's agents wear (spec 44.3), in the crew's dialog: a hat,
// glasses and headphones every agent without its own wears, shown on a few
// toys of the crew, its chief the star in the crown.

import { useT } from "../../i18n";
import type { BotShape, Wear } from "../../lib/protocol.gen";
import { BotAvatar } from "../bots/BotAvatar";
import { WearPicker } from "../bots/WearPicker";

/** A few agents of a crew, as the preview shows them. */
const PREVIEW: { shape: BotShape; color: string }[] = [
  { shape: "flower", color: "#ff5fa8" },
  { shape: "square", color: "#5ec8ff" },
  { shape: "drop", color: "#8b6bff" },
];

export function CrewWearField({ value, onChange }: { value: Wear; onChange(wear: Wear): void }) {
  const t = useT();
  const words = t.bots.wear;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 font-medium text-sm">{words.crewTitle}</legend>
      <div className="flex items-end gap-3" aria-hidden>
        <BotAvatar color="#ffcf3f" size={36} shape="star" wear={{ ...value, hat: "crown" }} />
        {PREVIEW.map((agent) => (
          <BotAvatar
            key={agent.shape}
            color={agent.color}
            size={36}
            shape={agent.shape}
            wear={value}
          />
        ))}
      </div>
      <WearPicker value={value} onChange={onChange} />
      <p className="text-muted text-xs">{words.crewHint}</p>
    </fieldset>
  );
}
