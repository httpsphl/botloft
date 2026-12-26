// What came with an update (spec 15.8): a line per thing, in the owner's
// words, with a way to go and see it.

import { ArrowRight } from "lucide-react";
import { useId } from "react";
import { useT } from "../../i18n";
import { useApp } from "../../store/context";
import { Button } from "../../ui/Button";
import { Dialog } from "../../ui/Dialog";
import { type Line, linesOf, type Place, type Version } from "./releases";

interface WhatsNewDialogProps {
  /** Newest first. */
  versions: Version[];
  /** Folded below the others: the owner heard of them already. */
  earlier?: Version[];
  onClose(): void;
}

export function WhatsNewDialog({ versions, earlier = [], onClose }: WhatsNewDialogProps) {
  const t = useT();
  const w = t.whatsNew;
  const openPage = useApp((state) => state.openPage);
  const openSettingsPart = useApp((state) => state.openSettingsPart);
  const go = (place: Place) => {
    onClose();
    if ("settings" in place) {
      openSettingsPart(place.settings);
    } else {
      openPage(place.page);
    }
  };
  return (
    <Dialog
      title={w.title}
      width="lg"
      onClose={onClose}
      footer={
        <Button variant="primary" onClick={onClose}>
          {w.done}
        </Button>
      }
    >
      <div className="flex flex-col gap-6">
        {versions.map((version) => (
          <Release key={version} version={version} onGo={go} />
        ))}
        {earlier.length > 0 && (
          <details>
            <summary className="cursor-pointer text-ink-soft text-sm hover:text-ink">
              {w.earlier}
            </summary>
            <div className="mt-4 flex flex-col gap-6">
              {earlier.map((version) => (
                <Release key={version} version={version} onGo={go} />
              ))}
            </div>
          </details>
        )}
      </div>
    </Dialog>
  );
}

function Release({ version, onGo }: { version: Version; onGo(place: Place): void }) {
  const t = useT();
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h3 id={titleId} className="font-medium text-muted text-sm">
        {t.whatsNew.version(version)}
      </h3>
      <ul className="flex flex-col gap-5">
        {linesOf(version, t.releases).map((line) => (
          <NewsLine key={line.id} line={line} onGo={onGo} />
        ))}
      </ul>
    </section>
  );
}

function NewsLine({ line, onGo }: { line: Line; onGo(place: Place): void }) {
  const w = useT().whatsNew;
  const { icon: Icon, place } = line;
  return (
    <li className="flex items-start gap-3.5">
      <span
        aria-hidden
        className="grid size-10 shrink-0 place-items-center rounded-xl bg-bubble text-ink-soft"
      >
        <Icon size={19} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <h4 className="font-semibold text-[15px] leading-snug">{line.title}</h4>
        <p className="text-ink-soft text-sm leading-relaxed">{line.body}</p>
        {place && (
          <button
            type="button"
            aria-label={w.showMeLabel(line.title)}
            onClick={() => onGo(place)}
            className="mt-0.5 inline-flex items-center gap-1 rounded-md font-medium text-ink text-sm underline-offset-4 hover:underline"
          >
            {w.showMe}
            <ArrowRight aria-hidden size={14} />
          </button>
        )}
      </div>
    </li>
  );
}
