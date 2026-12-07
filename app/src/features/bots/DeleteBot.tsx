import { useRef, useState } from "react";
import { useT } from "../../i18n";
import type { Bot, Crew } from "../../lib/protocol.gen";
import { useApi, useApp } from "../../store/context";
import { Confirm } from "../../ui/Confirm";
import { KeptFolder } from "../../ui/KeptFolder";
import { attempt } from "../../ui/toast";
import { useIsMain } from "../assistants/useMain";
import { LoseChief } from "../crews/LoseChief";

/**
 * Asks before deleting a bot for good (spec 7.6), saying what goes and
 * what stays, with the choice to send its folder to the Recycle Bin.
 * `chiefOf` is the crew it leads, if it leads one: then one more question
 * says what the crew loses without a chief (spec 10.2).
 */
export function DeleteBot({
  bot,
  chiefOf,
  onClose,
  onDeleted,
}: {
  bot: Bot;
  chiefOf?: Crew | undefined;
  onClose(): void;
  onDeleted?(): void;
}) {
  const t = useT();
  const words = t.bots.header;
  const main = useIsMain(bot.id);
  const api = useApi();
  const dropBot = useApp((state) => state.dropBot);
  // The folder stays unless the owner says otherwise.
  const [recycle, setRecycle] = useState(false);
  const [lastStep, setLastStep] = useState(false);
  // The first question closes once answered, unless the chief's follows.
  const next = useRef(false);
  const remove = () =>
    attempt(words.failed.delete, async () => {
      const asked = recycle ? { botId: bot.id, recycleFolder: true } : { botId: bot.id };
      dropBot((await api.call("bots.delete", asked)).botId);
      onDeleted?.();
    });

  if (lastStep && chiefOf) {
    return (
      <LoseChief
        crew={chiefOf}
        confirmLabel={t.crews.chief.lose.delete}
        onConfirm={remove}
        onClose={onClose}
      />
    );
  }
  return (
    <Confirm
      title={words.deleteConfirm.title(bot.name)}
      confirmLabel={words.deleteConfirm.confirm}
      onClose={() => {
        if (!next.current) {
          onClose();
        }
        next.current = false;
      }}
      onConfirm={async () => {
        if (!chiefOf) {
          return remove();
        }
        next.current = true;
        setLastStep(true);
      }}
    >
      <p>
        {words.deleteConfirm.removed(bot.name, bot.archivedAt === null)}
        {chiefOf !== undefined && ` ${words.deleteConfirm.chief(chiefOf.name)}`}
      </p>
      {main && <p>{t.assistants.main.losesNote(bot.name)}</p>}
      <KeptFolder
        path={bot.workspace}
        recycle={{ label: words.deleteConfirm.recycle, checked: recycle, onChange: setRecycle }}
      >
        {recycle ? words.deleteConfirm.recycled(bot.name) : words.deleteConfirm.kept(bot.name)}
      </KeptFolder>
    </Confirm>
  );
}
