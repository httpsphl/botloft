// A plan's steps in a document (spec 48.3): a timeline with the number in a
// circle, filled with a check once done and in the work color while going.

import { Check } from "lucide-react";
import { useT } from "../../i18n";
import type { CardStep, StepStatus } from "../../lib/protocol.gen";
import { Badge } from "../../ui/Badge";
import { TONES } from "../../ui/tone";
import { Markdown } from "../chat/Markdown";

function circle(status: StepStatus | undefined): string {
  if (status === "done") {
    return TONES.ok.solid;
  }
  if (status === "doing") {
    return TONES.work.solid;
  }
  return "border border-line-strong bg-canvas text-ink-soft";
}

export function DocSteps({ items }: { items: CardStep[] }) {
  const t = useT().documents;
  return (
    <ol className="flex flex-col">
      {items.map((step, at) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: steps have no ids and never move
          key={at}
          data-status={step.status ?? "todo"}
          className="relative flex gap-3 pb-4 last:pb-0"
        >
          {at < items.length - 1 && (
            <span aria-hidden className="absolute top-8 bottom-1 left-3.5 w-px bg-line" />
          )}
          <span
            aria-hidden
            className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-semibold text-xs tabular-nums ${circle(step.status)}`}
          >
            {step.status === "done" ? <Check size={14} strokeWidth={2.5} /> : at + 1}
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-sm">
              <span className="sr-only">{`${at + 1}.`}</span>
              <span>{step.title}</span>
              {step.status === "doing" && <Badge tone="work">{t.steps.doing}</Badge>}
              {step.status === "done" && <span className="sr-only">{t.steps.done}</span>}
            </p>
            {step.text && (
              <div className="mt-1 text-ink-soft text-sm">
                <Markdown text={step.text} />
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
