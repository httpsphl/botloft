// The conversation the chat shows, under the agent's name (spec 40.7): a
// tap lists the agent's conversations, to go to another, start a new one,
// or name or archive the open one. Shown only by a computer that lists them
// (`conversations`) and for an agent that has or may have more than one.

import { Check, ChevronDown, Plus } from "lucide-react";
import { useState } from "react";
import { useT } from "../i18n";
import { when } from "../lib/format";
import type { PhoneConversation } from "../lib/protocol.gen";
import type { ConvoList } from "./convos";
import { can } from "./hello";
import { PhoneButton } from "./parts";
import type { PhoneApi, PhoneState } from "./phoneApi";
import { Sheet } from "./shell/Sheet";

/** The open chat's agent's conversations, when there is a choice to show. */
export function choiceOf(state: PhoneState): ConvoList | null {
  const { convo, convos } = state;
  if (!convo || !convos || convos.botId !== convo.botId || !convos.loaded) {
    return null;
  }
  const choice = convos.list.length > 1 || convos.canCreate;
  return can(state, "conversations") && choice ? convos : null;
}

function useTitle() {
  const w = useT().conversations;
  return (one: PhoneConversation | undefined) => (one?.main ? w.main : (one?.title ?? w.untitled));
}

/** The agent's name, and under it the open conversation, which opens the list. */
export function ConvoTitle({
  api,
  state,
  name,
  convos,
}: {
  api: PhoneApi;
  state: PhoneState;
  name: string;
  convos: ConvoList;
}) {
  const pick = useT().phoneTurn.convoPick;
  const titleOf = useTitle();
  const [open, setOpen] = useState(false);
  const current = convos.list.find((one) => one.id === state.convo?.conversationId);
  return (
    <h1 className="min-w-0 flex-1">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={pick(name, titleOf(current))}
        onClick={() => setOpen(true)}
        className="flex min-h-11 w-full min-w-0 flex-col items-start justify-center text-left"
      >
        <span className="w-full truncate font-semibold text-lg">{name}</span>
        <span className="flex max-w-full items-center gap-1 text-muted text-xs">
          <span className="truncate">{titleOf(current)}</span>
          <ChevronDown aria-hidden size={14} className="flex-none" />
        </span>
      </button>
      {open && (
        <ConvoSheet
          api={api}
          state={state}
          name={name}
          convos={convos}
          onClose={() => setOpen(false)}
        />
      )}
    </h1>
  );
}

function ConvoSheet({
  api,
  state,
  name,
  convos,
  onClose,
}: {
  api: PhoneApi;
  state: PhoneState;
  name: string;
  convos: ConvoList;
  onClose(): void;
}) {
  const t = useT();
  const w = t.conversations;
  const titleOf = useTitle();
  const botId = convos.botId;
  const openId = state.convo?.conversationId;
  const current = convos.list.find((one) => one.id === openId);
  const [mode, setMode] = useState<"list" | "rename" | "archive">("list");
  const [title, setTitle] = useState(current?.title ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = (id: string) => {
    onClose();
    if (id !== openId) {
      void api.openChat(botId, id);
    }
  };
  /** After archiving the open one, the chat goes back to the main one. */
  const toMain = () => {
    onClose();
    void api.openChat(botId);
  };
  const run = async (work: () => Promise<{ ok: boolean }>, failed: string, then: () => void) => {
    setBusy(true);
    setError(null);
    const done = await work();
    setBusy(false);
    if (done.ok) {
      then();
    } else {
      setError(failed);
    }
  };
  const create = async () => {
    setBusy(true);
    setError(null);
    const done = await api.newConversation(botId);
    setBusy(false);
    if (done.ok && done.conversationId) {
      go(done.conversationId);
    } else {
      setError(w.newFailed);
    }
  };

  const sheetTitle =
    mode === "rename"
      ? w.renameTitle
      : mode === "archive"
        ? w.archiveTitle(titleOf(current))
        : w.listOf(name);
  const back = (
    <PhoneButton disabled={busy} onClick={() => setMode("list")}>
      {t.common.cancel}
    </PhoneButton>
  );
  const footer =
    mode === "rename" ? (
      <>
        {back}
        <PhoneButton
          look="primary"
          type="submit"
          form="convo-title"
          disabled={busy || !title.trim()}
        >
          {w.save}
        </PhoneButton>
      </>
    ) : mode === "archive" ? (
      <>
        {back}
        <PhoneButton
          look="danger"
          disabled={busy || !current}
          onClick={() =>
            current && void run(() => api.archiveConversation(current.id), w.archiveFailed, toMain)
          }
        >
          {w.archive}
        </PhoneButton>
      </>
    ) : (
      <>
        {convos.canCreate && (
          <PhoneButton disabled={busy} onClick={() => void create()}>
            <Plus aria-hidden size={18} />
            {w.new}
          </PhoneButton>
        )}
        {current && !current.main && (
          <>
            <PhoneButton disabled={busy} onClick={() => setMode("rename")}>
              {w.renameOpen}
            </PhoneButton>
            <PhoneButton disabled={busy} onClick={() => setMode("archive")}>
              {w.archiveOpen}
            </PhoneButton>
          </>
        )}
      </>
    );

  return (
    <Sheet title={sheetTitle} onClose={onClose} busy={busy} footer={footer}>
      <div className="flex flex-col gap-3">
        {mode === "list" && (
          <ul className="flex flex-col">
            {convos.list.map((one) => {
              const here = one.id === openId;
              return (
                <li key={one.id}>
                  <button
                    type="button"
                    aria-current={here ? "true" : undefined}
                    disabled={busy}
                    onClick={() => go(one.id)}
                    className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left active:bg-sunken"
                  >
                    <span className={`min-w-0 flex-1 truncate ${here ? "font-semibold" : ""}`}>
                      {titleOf(one)}
                    </span>
                    <time
                      className="flex-none text-muted text-xs"
                      dateTime={new Date(one.lastActivity).toISOString()}
                    >
                      {when(one.lastActivity)}
                    </time>
                    <Check
                      aria-hidden
                      size={18}
                      className={here ? "flex-none" : "invisible flex-none"}
                    />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {mode === "rename" && (
          <form
            id="convo-title"
            className="flex flex-col gap-1"
            onSubmit={(event) => {
              event.preventDefault();
              if (current && title.trim()) {
                void run(
                  () => api.renameConversation(current.id, title.trim()),
                  w.renameFailed,
                  () => setMode("list"),
                );
              }
            }}
          >
            <label htmlFor="convo-title-field" className="text-muted text-sm">
              {w.titleLabel}
            </label>
            <input
              id="convo-title-field"
              value={title}
              maxLength={64}
              onChange={(event) => setTitle(event.target.value)}
              className="min-h-12 rounded-xl border border-line bg-panel px-3 text-base"
            />
          </form>
        )}
        {mode === "archive" && (
          <>
            <p className="text-ink-soft text-sm">{w.archiveBody}</p>
            <p className="text-muted text-sm">{t.phoneTurn.archiveBack}</p>
          </>
        )}
        {error && (
          <p role="alert" className="text-danger text-sm">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
