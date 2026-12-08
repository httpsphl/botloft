// The "+" at the top of Chats and of Routines (spec 28.19): with a computer
// that creates from the phone, it opens the sheet for a new agent or a new
// routine. Without the PIN's powers, the sheet says why it cannot.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { can } from "./hello";
import { NewAgentSheet } from "./NewAgentSheet";
import { NewRoutineSheet } from "./NewRoutineSheet";
import type { PhoneApi, PhoneState } from "./phoneApi";

export function NewButton({
  api,
  state,
  tab,
  crew,
}: {
  api: PhoneApi;
  state: PhoneState;
  tab: "chats" | "routines";
  /** The crew the list shows, for a new agent to start in. */
  crew: string | null;
}) {
  const w = useT().phoneCreate;
  const [open, setOpen] = useState(false);
  if (!can(state, "create")) {
    return null;
  }
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        aria-label={tab === "chats" ? w.newAgent : w.newRoutine}
        onClick={() => setOpen(true)}
        className="-my-1 inline-flex h-11 w-11 flex-none items-center justify-center rounded-xl text-ink active:bg-sunken"
      >
        <Plus aria-hidden size={24} />
      </button>
      {open &&
        (tab === "chats" ? (
          <NewAgentSheet api={api} state={state} crew={crew} onClose={close} />
        ) : (
          <NewRoutineSheet api={api} state={state} onClose={close} />
        ))}
    </>
  );
}
