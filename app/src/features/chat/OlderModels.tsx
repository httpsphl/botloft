// The earlier versions at the end of an engine's models, folded until the
// owner opens them or the agent is on one of them (spec 53.3, 53.8).

import { ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useT } from "../../i18n";
import { POPOVER_ITEM } from "../../ui/surface";

export function OlderModels({ inUse, children }: { inUse: boolean; children: ReactNode[] }) {
  const m = useT().chat.model;
  const [unfolded, setUnfolded] = useState(false);
  if (children.length === 0) {
    return null;
  }
  if (!unfolded && !inUse) {
    return (
      <button
        type="button"
        role="menuitem"
        aria-expanded={false}
        onClick={() => setUnfolded(true)}
        className={`py-2 text-ink-soft ${POPOVER_ITEM}`}
      >
        <ChevronRight aria-hidden size={14} className="shrink-0 opacity-60" />
        {m.older}
      </button>
    );
  }
  return (
    <>
      <p className="px-2.5 pt-2 pb-1 font-medium text-muted text-xs">{m.older}</p>
      {children}
    </>
  );
}
