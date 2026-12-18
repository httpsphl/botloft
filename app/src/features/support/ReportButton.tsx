// "Send report" on the screens of a part that broke (spec 52.4): opens the
// box in a dialog, and sends through the app's own connection.

import { Send } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import { Button } from "../../ui/Button";
import { ReportDialog } from "./ReportDialog";

export function ReportButton({ size }: { size?: "sm" }) {
  const t = useT().support;
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button icon={Send} {...(size ? { size } : {})} onClick={() => setOpen(true)}>
        {t.sendReport}
      </Button>
      {open && <ReportDialog onClose={() => setOpen(false)} />}
    </>
  );
}
