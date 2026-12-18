// The report of a problem in a dialog, for the parts of the app that broke
// while the rest still works (spec 52.4). It sits on the page itself (the
// Dialog), so the broken part behind it does not matter, and it reads the
// connection and the page from the app, not from what broke.

import { useState } from "react";
import { useT } from "../../i18n";
import { Dialog } from "../../ui/Dialog";
import { ReportBox } from "./ReportBox";
import { useReportText } from "./reportFacts";
import { useReportSender } from "./useReportSender";

export function ReportDialog({ onClose }: { onClose: () => void }) {
  const t = useT().support;
  const details = useReportText();
  const send = useReportSender("problem");
  // Once it went, "nothing is sent until you click Send" would contradict "Sent".
  const [sent, setSent] = useState(false);
  return (
    <Dialog title={t.title.problem} onClose={onClose}>
      {!sent && <p className="mb-3 text-ink-soft text-sm">{t.problemIntro}</p>}
      <ReportBox kind="problem" details={details} send={send} onSent={() => setSent(true)} />
    </Dialog>
  );
}
