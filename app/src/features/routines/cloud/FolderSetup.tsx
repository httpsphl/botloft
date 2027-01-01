// The crew's private folder on GitHub (spec 54.5): the owner makes it there,
// with the steps here, and gives its address.

import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useT } from "../../../i18n";
import type { Bot } from "../../../lib/protocol.gen";
import { useApi, useHost } from "../../../store/context";
import { Button } from "../../../ui/Button";
import { Callout } from "../../../ui/Callout";
import { TextField } from "../../../ui/Field";
import { attempt } from "../../../ui/toast";
import { cloudError } from "./cloudError";

const NEW_FOLDER = "https://github.com/new?name=botloft-cloud&visibility=private";
const CLAUDE_CODE = "https://claude.ai/code";

export function FolderSetup({ bot, onReady }: { bot: Bot; onReady(): void }) {
  const t = useT();
  const f = t.cloudRoutines.folder;
  const api = useApi();
  const host = useHost();
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const use = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.call("cloudTasks.setFolder", { botId: bot.id, address });
      onReady();
    } catch (failure) {
      setError(cloudError(t, failure));
      setBusy(false);
    }
  };
  const go = (url: string) => attempt(f.openFailed, () => host.openUrl(url));

  return (
    <Callout
      tone="warn"
      title={f.title}
      action={
        !open && (
          <Button size="sm" onClick={() => setOpen(true)}>
            {f.how}
          </Button>
        )
      }
    >
      <p>{f.body}</p>
      {open && (
        <div className="mt-3 flex flex-col gap-3">
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            <li>
              {f.create}{" "}
              <Button size="sm" icon={ExternalLink} onClick={() => go(NEW_FOLDER)}>
                {f.openGithub}
              </Button>
            </li>
            <li>
              {f.allow}{" "}
              <Button size="sm" icon={ExternalLink} onClick={() => go(CLAUDE_CODE)}>
                {f.openClaude}
              </Button>
            </li>
            <li>{f.paste}</li>
          </ol>
          <TextField
            label={f.address}
            value={address}
            placeholder="https://github.com/ana/botloft-cloud"
            onChange={(event) => setAddress(event.target.value)}
            onKeyDown={(event) => {
              // Not the routine's form around it.
              if (event.key === "Enter") {
                event.preventDefault();
                if (address.trim() && !busy) {
                  void use();
                }
              }
            }}
          />
          {error && (
            <p role="alert" className="text-danger text-sm">
              {error}
            </p>
          )}
          <div>
            <Button size="sm" disabled={busy || !address.trim()} onClick={() => void use()}>
              {busy ? f.using : f.use}
            </Button>
          </div>
        </div>
      )}
    </Callout>
  );
}
