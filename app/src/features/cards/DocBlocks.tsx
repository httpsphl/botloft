// Blocks made for documents (spec 48.3), which cards take too: a highlight,
// key numbers and a checklist. What the agent wrote shows as it wrote it.

import {
  Check,
  CircleCheck,
  Info,
  type LucideIcon,
  OctagonAlert,
  TriangleAlert,
} from "lucide-react";
import { useT } from "../../i18n";
import type { CalloutTone, CardCheck, CardStat } from "../../lib/protocol.gen";
import { TONES, type Tone } from "../../ui/tone";
import { Markdown } from "../chat/Markdown";

const CALLOUTS: Record<CalloutTone, { icon: LucideIcon; tone: Tone }> = {
  info: { icon: Info, tone: "work" },
  success: { icon: CircleCheck, tone: "ok" },
  warning: { icon: TriangleAlert, tone: "warn" },
  danger: { icon: OctagonAlert, tone: "danger" },
};

export function DocCallout({
  tone,
  title,
  text,
}: {
  tone: CalloutTone;
  title?: string | undefined;
  text: string;
}) {
  const t = useT().documents;
  const look = CALLOUTS[tone];
  const Icon = look.icon;
  return (
    <div
      role="note"
      aria-label={title ?? t.tones[tone]}
      data-tone={tone}
      className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 ${TONES[look.tone].frame}`}
    >
      <Icon aria-hidden size={16} className={`mt-0.5 shrink-0 ${TONES[look.tone].text}`} />
      <div className="min-w-0 flex-1 text-sm">
        {title && <p className="mb-0.5 font-semibold">{title}</p>}
        <Markdown text={text} />
      </div>
    </div>
  );
}

export function DocStats({ items }: { items: CardStat[] }) {
  return (
    <dl className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(8.5rem,1fr))]">
      {items.map((item, at) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: numbers have no ids and never move
          key={at}
          className="flex flex-col rounded-xl border border-line bg-canvas px-3.5 py-3"
        >
          <dt className="order-2 mt-1 text-muted text-xs">{item.label}</dt>
          <dd className="order-1 font-semibold text-xl tabular-nums leading-tight tracking-tight">
            {item.value}
          </dd>
          {item.note && <dd className="order-3 mt-1 text-ink-soft text-xs">{item.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

export function DocChecklist({ items }: { items: CardCheck[] }) {
  const t = useT().documents;
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item, at) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: items have no ids and never move
          key={at}
          className="flex items-start gap-2.5 text-sm"
        >
          <span
            aria-hidden
            className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded ${
              item.done ? TONES.ok.solid : "border border-line-strong"
            }`}
          >
            {item.done && <Check size={11} strokeWidth={3} />}
          </span>
          <span className="sr-only">
            {item.done ? t.checked(item.text) : t.unchecked(item.text)}
          </span>
          <span aria-hidden className={item.done ? "text-ink-soft" : undefined}>
            {item.text}
          </span>
        </li>
      ))}
    </ul>
  );
}
