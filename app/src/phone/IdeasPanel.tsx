// The ideas on the phone (spec 49.3, 49.6): the same catalog as on the
// computer, by group; one opens a sheet that says how it goes, and "Let's
// go" sends its phrase to the chat.

import { useState } from "react";
import { GROUPS, IDEAS, type IdeaId, ideaOf, startOf } from "../features/ideas/ideas";
import { useT } from "../i18n";
import { Dialog } from "../ui/Dialog";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";

interface Props {
  api: PhoneApi;
  state: PhoneState;
  name: string;
  send(text: string): Promise<boolean>;
}

export function IdeasPanel({ send }: Props) {
  const words = useT().ideas;
  const [chosen, setChosen] = useState<IdeaId | null>(null);
  return (
    <section aria-label={words.tab} className="flex flex-col gap-4 pb-6">
      <p className="text-ink-soft text-sm">{words.intro}</p>
      {GROUPS.map((group) => (
        <div key={group} className="flex flex-col gap-2">
          <h2 className="font-semibold text-base">{words.groups[group]}</h2>
          {IDEAS.filter((idea) => idea.group === group).map((idea) => {
            const Icon = idea.icon;
            const text = words.items[idea.id];
            return (
              <button
                key={idea.id}
                type="button"
                onClick={() => setChosen(idea.id)}
                className="flex items-start gap-3 rounded-bubble border border-line bg-panel p-4 text-left shadow-rest active:scale-[0.99]"
              >
                <Icon aria-hidden size={20} className="mt-0.5 flex-none text-ink-soft" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="font-medium">{text.title}</span>
                  <span className="text-ink-soft text-sm">{text.how}</span>
                  <span className="text-muted text-xs">{words.kinds[idea.kind].tag}</span>
                </span>
              </button>
            );
          })}
        </div>
      ))}
      {chosen && <IdeaSheet id={chosen} send={send} close={() => setChosen(null)} />}
    </section>
  );
}

function IdeaSheet({
  id,
  send,
  close,
}: {
  id: IdeaId;
  send(text: string): Promise<boolean>;
  close(): void;
}) {
  const all = useT();
  const words = all.ideas;
  const idea = ideaOf(id);
  const text = words.items[id];
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async () => {
    setSending(true);
    setFailed(false);
    const sent = await send(startOf(words, id));
    setSending(false);
    if (sent) {
      close();
    } else {
      setFailed(true);
    }
  };
  return (
    <Dialog
      title={text.title}
      onClose={sending ? () => undefined : close}
      footer={
        <div className="flex w-full gap-2">
          <PhoneButton disabled={sending} onClick={close}>
            {all.phoneMain.cancel}
          </PhoneButton>
          <PhoneButton look="primary" disabled={sending} onClick={go}>
            {words.go}
          </PhoneButton>
        </div>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-ink-soft">{text.how}</p>
        <p className="text-ink-soft">
          <span className="font-medium text-ink">{words.kinds[idea.kind].tag}.</span>{" "}
          {words.kinds[idea.kind].how}
        </p>
        {idea.needs.length > 0 && (
          <p className="text-muted">
            {words.uses}: {idea.needs.map((need) => words.needs[need]).join("; ")}.
          </p>
        )}
        {failed && (
          <p role="alert" className="text-danger">
            {words.sendFailed}
          </p>
        )}
      </div>
    </Dialog>
  );
}
