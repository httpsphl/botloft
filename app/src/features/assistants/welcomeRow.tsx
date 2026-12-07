// The two chat rows of the main assistant's first contact (spec 49.2): the
// welcome itself, and the one quiet line for what Botloft asks the assistant
// once it has its name.

import type { ReactNode } from "react";
import { useT } from "../../i18n";
import type { Bot } from "../../lib/protocol.gen";
import { isWelcome, type Row } from "../chat/rows";
import { WelcomeCard } from "./WelcomeCard";

/** What the assistant read is the daemon's own business: this stands for it. */
function Named() {
  return (
    <li className="flex justify-center">
      <span className="text-muted text-xs">{useT().assistants.welcome.named}</span>
    </li>
  );
}

/**
 * The row at `index` when it belongs to the welcome, or `null` for the chat
 * to draw it as usual. `busy` is a reply on its way, which closes the choice
 * of a name like anything that came after the welcome.
 */
export function welcomeRow(rows: Row[], index: number, bot: Bot, busy: boolean): ReactNode | null {
  const row = rows[index];
  if (row?.kind === "notice" && isWelcome(row)) {
    return (
      <WelcomeCard
        key={row.key}
        bot={bot}
        open={index === rows.length - 1 && !busy}
        at={row.item.createdAt}
      />
    );
  }
  if (row?.kind === "inbound" && row.message.fromKind === "system" && isWelcome(rows[index - 1])) {
    return <Named key={row.key} />;
  }
  return null;
}
