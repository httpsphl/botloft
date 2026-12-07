// A tool call opened on the phone (spec 28.12): what the agent said it was
// doing, what the call was given (an edit as its diff) and what came back.
// It comes from the computer only when asked, cut to fit one message.

import { useCallback, useEffect, useMemo, useState } from "react";
import { EditDiff } from "../features/chat/EditDiff";
import { editDiffs, isEditTool } from "../features/chat/lineDiff";
import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { Sheet } from "./shell/Sheet";
import type { ToolDetail } from "./turnTalk";

const BLOCK =
  "max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-xl bg-bubble px-3 py-2 font-mono text-xs leading-relaxed";

/** JSON indented for reading; anything else as it came. */
function pretty(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function Part({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="font-medium text-ink-soft text-sm">{label}</h3>
      {children}
    </section>
  );
}

export function ToolSheet({
  itemId,
  name,
  title,
  api,
  onClose,
}: {
  itemId: string;
  /** The tool's own name, to read an edit's input. */
  name: string;
  title: string;
  api: PhoneApi;
  onClose(): void;
}) {
  const w = useT().phoneTurn;
  const [detail, setDetail] = useState<ToolDetail | null | "loading">("loading");
  const ask = useCallback(() => {
    setDetail("loading");
    return api.toolDetail(itemId);
  }, [api, itemId]);
  useEffect(() => {
    let here = true;
    void ask().then((got) => {
      if (here) {
        setDetail(got);
      }
    });
    return () => {
      here = false;
    };
  }, [ask]);
  const input = detail !== "loading" && detail !== null ? detail.input : null;
  const diffs = useMemo(
    () => (input !== null && isEditTool(name) ? editDiffs(name, input) : null),
    [name, input],
  );

  let body: React.ReactNode;
  if (detail === "loading") {
    body = (
      <div role="status" className="flex flex-col gap-3">
        <span
          aria-hidden
          className="block h-24 w-full rounded-xl bg-bubble motion-safe:animate-pulse [animation-duration:1.6s]"
        />
        <p className="text-ink-soft">{w.loading}</p>
      </div>
    );
  } else if (detail === null) {
    body = (
      <div className="flex flex-col gap-3">
        <Callout tone="warn" title={w.failed} />
        <PhoneButton onClick={() => void ask().then(setDetail)}>{w.retry}</PhoneButton>
      </div>
    );
  } else {
    body = (
      <div className="flex flex-col gap-4">
        {detail.explanation && (
          <Part label={w.said}>
            <p className="whitespace-pre-wrap break-words text-base">{detail.explanation}</p>
          </Part>
        )}
        <Part label={w.input}>
          {diffs ? <EditDiff diffs={diffs} /> : <pre className={BLOCK}>{pretty(detail.input)}</pre>}
        </Part>
        <Part label={w.output}>
          {detail.output ? (
            <pre className={BLOCK}>{detail.output}</pre>
          ) : (
            <p className="text-muted text-sm">{w.noOutput}</p>
          )}
        </Part>
        {detail.cut && <p className="text-muted text-xs">{w.cut}</p>}
      </div>
    );
  }
  return (
    <Sheet title={title} onClose={onClose}>
      {body}
    </Sheet>
  );
}
