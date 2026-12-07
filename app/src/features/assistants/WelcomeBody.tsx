// The main assistant's welcome (spec 49.2), as the computer and the phone
// both draw it: who it is, the names to choose from, and what it does.
// While `open`, the owner picks a name; after that only the words stay.

import { Check, Wrench } from "lucide-react";
import { type FormEvent, useState } from "react";
import { useT } from "../../i18n";
import { FIELD_LIMITS } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";

/** The names offered: the one it has, then others it does not have. */
export function offeredNames(current: string, suggested: readonly string[]): string[] {
  return [current, ...suggested.filter((name) => name !== current).slice(0, 2)];
}

export function WelcomeBody({
  name,
  owner,
  open,
  onName,
  onTools,
}: {
  /** What the assistant is called now. */
  name: string;
  /** The owner's first name, or empty. */
  owner: string;
  open: boolean;
  /** Takes the chosen name; `false` when it could not be saved. */
  onName(name: string): Promise<boolean>;
  /** Opens where the owner turns tools on; absent where there is no such place. */
  onTools?: () => void;
}) {
  const words = useT().assistants.welcome;
  const [other, setOther] = useState("");
  const [busy, setBusy] = useState(false);
  const choose = async (chosen: string) => {
    const clean = chosen.trim();
    if (!clean || busy) {
      return;
    }
    setBusy(true);
    // Saved, the chat moves on and the card closes; failed, it asks again.
    if (!(await onName(clean))) {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void choose(other);
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div>
        <p className="font-semibold text-base">{words.hello(owner)}</p>
        <p className="text-ink-soft">{words.intro}</p>
      </div>
      {open && (
        <fieldset disabled={busy} className="m-0 flex flex-col gap-2 border-0 p-0">
          <legend className="mb-2 p-0 font-medium">{words.ask}</legend>
          <div className="flex flex-wrap gap-2">
            {offeredNames(name, words.names).map((each) => (
              <Button key={each} onClick={() => choose(each)}>
                {each}
              </Button>
            ))}
          </div>
          <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
            <input
              aria-label={words.other}
              placeholder={words.other}
              value={other}
              maxLength={FIELD_LIMITS.name}
              onChange={(event) => setOther(event.target.value)}
              className="h-8 min-w-0 flex-1 rounded-lg border border-line-strong bg-panel px-2.5 text-sm outline-none focus:border-accent"
            />
            <Button type="submit" icon={Check} disabled={!other.trim()}>
              {words.confirm}
            </Button>
          </form>
        </fieldset>
      )}
      <ul className="flex list-disc flex-col gap-1 pl-5 text-ink-soft">
        {words.about.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {/* The tabs are the computer's page: where there is no Tools button, no tabs either. */}
      {onTools && <p className="text-muted">{words.tabs}</p>}
      {onTools && (
        <div className="flex flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 text-muted">{words.tools}</p>
          <Button variant="ghost" icon={Wrench} onClick={onTools}>
            {words.openTools}
          </Button>
        </div>
      )}
    </div>
  );
}
