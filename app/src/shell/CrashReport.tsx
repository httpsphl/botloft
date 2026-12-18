// The report box on the screen of a whole window that broke (spec 52.4):
// drawn right there, not in a dialog, since the dialog needs the app
// around it. The technical text is built without the app's store, and the
// send goes over a connection opened only for it (reportLink.ts).

import { useEffect, useMemo, useRef, useState } from "react";
import type { Connect } from "../features/onboarding/steps";
import { ReportBox } from "../features/support/ReportBox";
import { useReportText } from "../features/support/reportFacts";
import { useT } from "../i18n";
import type { Host } from "../lib/host";
import { reportLink } from "./reportLink";

export function CrashReport({ host, connect }: { host: Host; connect: Connect }) {
  const t = useT().support;
  const details = useReportText();
  const send = useMemo(() => reportLink(host, connect), [host, connect]);
  const block = useRef<HTMLElement>(null);
  // Once sent, "nothing is sent until you click Send" would contradict "Sent".
  const [sent, setSent] = useState(false);
  // The owner just asked for it: the keyboard goes to the note.
  useEffect(() => {
    block.current?.querySelector("textarea")?.focus();
  }, []);
  return (
    <section ref={block} aria-label={t.title.problem} className="mt-5 border-line border-t pt-4">
      <h2 className="font-semibold text-sm">{t.title.problem}</h2>
      {!sent && <p className="mt-1 mb-3 text-ink-soft text-sm">{t.problemIntro}</p>}
      <ReportBox kind="problem" details={details} send={send} onSent={() => setSent(true)} />
    </section>
  );
}
