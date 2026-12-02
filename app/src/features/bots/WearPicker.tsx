// What a toy wears, to pick (spec 44.3): a hat, glasses and headphones. The
// crown is not offered: it is the chief's, who wears it by itself.

import { useT } from "../../i18n";
import type { Glasses, Hat, Wear } from "../../lib/protocol.gen";

const HATS: Hat[] = ["none", "beret", "beanie", "party"];
const GLASSES: Glasses[] = ["none", "round", "square", "shades"];

function Chips<T extends string>({
  label,
  all,
  now,
  name,
  set,
}: {
  label: string;
  all: readonly T[];
  now: T;
  name(value: T): string;
  set(value: T): void;
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1.5" aria-label={label}>
      <span className="w-16 text-muted text-xs">{label}</span>
      {all.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={value === now}
          onClick={() => set(value)}
          className={`rounded-lg border px-2 py-1 text-xs ${
            value === now
              ? "border-accent bg-accent text-white"
              : "border-line-strong text-ink-soft hover:text-ink"
          }`}
        >
          {name(value)}
        </button>
      ))}
    </fieldset>
  );
}

export function WearPicker({ value, onChange }: { value: Wear; onChange(wear: Wear): void }) {
  const t = useT();
  const words = t.bots.wear;
  return (
    <div className="flex flex-col gap-2">
      <Chips
        label={words.hat}
        all={HATS}
        now={value.hat === "crown" ? "none" : value.hat}
        name={(hat) => words.hats[hat as Exclude<Hat, "crown">]}
        set={(hat) => onChange({ ...value, hat })}
      />
      <Chips
        label={words.glasses}
        all={GLASSES}
        now={value.glasses}
        name={(glasses) => words.glassesKinds[glasses]}
        set={(glasses) => onChange({ ...value, glasses })}
      />
      <Chips
        label={words.headphones}
        all={["off", "on"] as const}
        now={value.headphones ? "on" : "off"}
        name={(state) => (state === "on" ? words.on : words.off)}
        set={(state) => onChange({ ...value, headphones: state === "on" })}
      />
    </div>
  );
}
