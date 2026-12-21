// A request waiting for the owner, as the phone shows it (spec 28.5, 28.7):
// what the bot wants, what it says it is for, the whole request a tap away,
// and Allow or Deny. Allow is off for what is cut, and for what belongs to
// the computer unless this phone's PIN lets it; with the PIN, "Allow always"
// and "Only this time" too, after the PIN again if it was typed long ago.

import { useState } from "react";
import { alwaysLabel } from "../features/chat/alwaysLabel";
import { OriginLine } from "../features/chat/OriginLine";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { ApprovalCard } from "../lib/protocol.gen";
import { Callout } from "../ui/Callout";
import { BotDot, PhoneButton } from "./parts";
import type { AnswerHow } from "./phoneApi";
import { usePowers } from "./powers";
import { hasFacts, RequestFacts } from "./RequestFacts";

/** Which button was pressed, for its "Sending…". */
type Pressed = "allow" | "always" | "once" | "deny";

export function ApprovalView({
  card,
  sending,
  answer,
}: {
  card: ApprovalCard;
  sending: boolean;
  /** False if the answer could not be sent. */
  answer(allow: boolean, note?: string, how?: AnswerHow): Promise<boolean>;
}) {
  const words = useT();
  const t = words.phone;
  const a = t.approval;
  const powers = usePowers();
  const [all, setAll] = useState(false);
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState(false);
  const [pressed, setPressed] = useState<Pressed | null>(null);

  // What the PIN allows here: the computer's requests, and allowing for good.
  const pinAllows = card.withPin === true && powers.on;
  const canAllow = !card.cut && (!card.atComputer || pinAllows);
  const always = canAllow && powers.on ? (card.always ?? null) : null;
  const once = canAllow && card.once === true;
  // Something the PIN would open here, and it is not open.
  const closed =
    !card.cut &&
    !powers.on &&
    (card.atComputer ? card.withPin === true : card.always !== undefined);

  const send = async (how: Pressed) => {
    const allow = how !== "deny";
    if (allow && (card.atComputer || how === "always") && !(await powers.confirm())) {
      return;
    }
    setFailed(false);
    setPressed(how);
    const more: AnswerHow | null =
      how === "always" ? { always: true } : how === "once" ? { once: true } : null;
    const sent = await (more ? answer(true, note, more) : answer(allow, note));
    setFailed(!sent);
  };
  const label = (how: Pressed, text: string) => (sending && pressed === how ? a.sending : text);

  return (
    <article className="flex flex-col gap-3 rounded-bubble bg-bubble p-4">
      <header className="flex items-center gap-3">
        <BotDot botId={card.bot.id} name={card.bot.name} color={card.bot.color} />
        <div className="min-w-0">
          <p className="truncate font-semibold">{card.bot.name}</p>
          <p className="truncate text-muted text-xs">
            {t.inbox.inCrew(card.crew)} · {when(card.createdAt)}
          </p>
        </div>
      </header>

      <div>
        <p className="text-muted text-sm">{a.asks(card.bot.name)}</p>
        <p className="break-words font-medium text-base">{card.summary || card.toolName}</p>
        <OriginLine origin={card.origin} bot={card.bot.name} className="mt-1 text-sm" whole />
      </div>
      <RequestFacts card={card} />

      {card.explanation ? (
        <div className="rounded-xl bg-panel px-3 py-2.5">
          <p className="whitespace-pre-wrap break-words text-base">{card.explanation}</p>
          <p className="mt-1 text-muted text-xs">{a.explanationBy(card.bot.name)}</p>
        </div>
      ) : (
        canAllow &&
        !hasFacts(card) && <Callout tone="warn" title={a.noExplanation(card.bot.name)} />
      )}

      <div>
        <button
          type="button"
          aria-expanded={all}
          onClick={() => setAll(!all)}
          className="min-h-11 font-medium text-work text-sm underline underline-offset-2"
        >
          {all ? a.hideAll : a.showAll}
        </button>
        {all && (
          <pre
            data-selectable
            className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-panel p-3 font-mono text-sm"
          >
            {card.text}
          </pre>
        )}
      </div>

      {card.cut && <Callout tone="warn" title={a.cut} />}
      {!card.cut && card.atComputer && !pinAllows && <Callout tone="warn" title={a.atComputer} />}
      {closed && (
        <p className="text-muted text-sm">
          {powers.pin ? words.phonePowers.offHere : words.phonePowers.needsPin}
        </p>
      )}

      <label className="flex flex-col gap-1 text-muted text-sm">
        {a.noteLabel}
        <input
          value={note}
          maxLength={500}
          onChange={(event) => setNote(event.target.value)}
          className="h-12 rounded-xl border border-line-strong bg-panel px-3 text-base text-ink"
        />
      </label>

      <div className="flex gap-3">
        <PhoneButton look="primary" disabled={!canAllow || sending} onClick={() => send("allow")}>
          {label("allow", a.allow)}
        </PhoneButton>
        <PhoneButton look="danger" disabled={sending} onClick={() => send("deny")}>
          {label("deny", a.deny)}
        </PhoneButton>
      </div>
      {once && (
        <PhoneButton disabled={sending} onClick={() => send("once")} className="flex-none">
          {label("once", words.chat.approval.once)}
        </PhoneButton>
      )}
      {always && (
        <PhoneButton disabled={sending} onClick={() => send("always")} className="flex-none">
          {label("always", alwaysLabel(always, words.chat.approval.always))}
        </PhoneButton>
      )}
      {failed && (
        <p role="alert" className="text-danger text-sm">
          {a.failed}
        </p>
      )}
    </article>
  );
}
