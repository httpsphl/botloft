// The panel beside an agent's chat, when it breaks while drawn (spec 15.3).
// The open panel is kept in the store, so drawing it again would break
// again: the way out is to close it, and the chat beside it stays.

import { CircleAlert } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { useT } from "../../i18n";
import { Button } from "../../ui/Button";
import { crashText } from "../../ui/crash";
import { Details } from "../../ui/Details";
import { ErrorBoundary } from "../../ui/ErrorBoundary";
import { useTakeFocus } from "../../ui/takeFocus";

interface Props {
  /** The panel on screen; another one starts over. */
  shown: string | null;
  /** The owner closed it: nothing slides out, it is just gone. */
  closed: boolean;
  onClose: () => void;
  /** Tells the panels the one leaving is gone (usePanel). */
  onGone: (() => void) | undefined;
}

export function PanelGuard({ children, ...props }: Props & { children: ReactNode }) {
  return (
    <ErrorBoundary
      resetKey={props.shown ?? ""}
      fallback={({ error }) => <PanelCrashed error={error} {...props} />}
    >
      {children}
    </ErrorBoundary>
  );
}

function PanelCrashed({ error, closed, onClose, onGone }: Props & { error: unknown }) {
  const t = useT();
  const block = useTakeFocus<HTMLDivElement>();
  useEffect(() => {
    if (closed) {
      onGone?.();
    }
  }, [closed, onGone]);
  if (closed) {
    return null;
  }
  return (
    <aside
      aria-label={t.shell.crash.panel}
      className="flex w-72 shrink-0 flex-col border-line border-l bg-panel p-5"
    >
      <div ref={block} role="alert" className="my-auto flex flex-col items-center text-center">
        <CircleAlert aria-hidden size={20} className="text-danger" />
        <p className="mt-2 font-semibold text-sm">{t.shell.crash.panel}</p>
        <div className="mt-3">
          <Button size="sm" onClick={onClose}>
            {t.shell.crash.closePanel}
          </Button>
        </div>
        <div className="self-stretch text-left [&_summary]:text-center">
          <Details>{crashText(error)}</Details>
        </div>
      </div>
    </aside>
  );
}
