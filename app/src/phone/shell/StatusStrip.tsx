// One line at the top when something keeps the phone from the computer
// (spec 28.7): no connection first, then the computer off. Never a stack.

import { CloudOff, MonitorOff } from "lucide-react";
import { useT } from "../../i18n";
import type { PhoneState } from "../phoneApi";

export function StatusStrip({ state }: { state: Pick<PhoneState, "link" | "computer"> }) {
  const t = useT().phone.inbox;
  const [Icon, text] =
    state.link !== "online"
      ? [CloudOff, t.noConnection]
      : state.computer === "offline"
        ? [MonitorOff, t.computerOff]
        : [null, null];
  if (!Icon) {
    return null;
  }
  return (
    <p
      role="status"
      className="flex items-start gap-2 rounded-xl bg-bubble px-3 py-2 text-ink-soft text-sm"
    >
      <Icon aria-hidden size={16} className="mt-0.5 flex-none" />
      <span>{text}</span>
    </p>
  );
}
