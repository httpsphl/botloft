// "New routine" where it could be for any of several agents (spec 20.9): the
// routines page and a crew's routines tab. The dialog asks which agent.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { RoutineDialog } from "./RoutineDialog";

export function NewRoutine({
  bots,
  variant = "primary",
  className = "",
}: {
  /** The agents it may be for; the first is picked to start with. */
  bots: Bot[];
  variant?: "primary" | "secondary";
  className?: string;
}) {
  const r = useT().routines;
  const [open, setOpen] = useState(false);
  const [first] = bots;
  if (!first) {
    return null;
  }
  return (
    <>
      <Button variant={variant} icon={Plus} className={className} onClick={() => setOpen(true)}>
        {r.newRoutine}
      </Button>
      {open && <RoutineDialog bot={first} choices={bots} onClose={() => setOpen(false)} />}
    </>
  );
}
