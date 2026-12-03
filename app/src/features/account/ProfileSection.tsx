// Settings, "Account": the account's picture and name (spec 47.6), which
// the foot of the rail shows on every computer of the account.

import { ImageUp, Trash2 } from "lucide-react";
import { type ChangeEvent, useRef, useState } from "react";
import { useT } from "../../i18n";
import type { CloudStatus } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { TextField } from "../../ui/Field";
import { LOGO_ACCEPT, LogoFileError, logoError, logoFromFile } from "../crews/logoFile";
import { backupError } from "./backupError";
import { useAccountPhoto } from "./useAccountPhoto";

export function ProfileSection({
  status,
  refresh,
}: {
  status: CloudStatus;
  refresh(): Promise<void>;
}) {
  const t = useT();
  const p = t.account.profile;
  const api = useApi();
  const photo = useAccountPhoto();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(status.name ?? "");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      await work();
    } catch (failure) {
      setProblem(backupError(failure, p.reasons));
    }
    setBusy(false);
  };

  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void run(async () => {
      let image: Awaited<ReturnType<typeof logoFromFile>>["image"];
      try {
        image = (await logoFromFile(file)).image;
      } catch (failure) {
        const reason = failure instanceof LogoFileError ? failure.reason : "logo_not_a_picture";
        throw new Error(logoError(reason, t.crews.logo.errors) ?? p.failed);
      }
      await api.call("cloud.photo_set", { image });
      photo.refresh();
    });
  };

  const save = () =>
    run(async () => {
      await api.call("cloud.profile_set", { name: name.trim() });
      setSaved(true);
      await refresh();
    });

  const initial = Array.from(name.trim() || status.email || "?")[0]?.toUpperCase();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {photo.url ? (
          <img src={photo.url} alt={p.photo} className="size-16 rounded-full object-cover" />
        ) : (
          <span
            aria-hidden
            className="grid size-16 place-items-center rounded-full bg-ink font-semibold text-canvas text-xl"
          >
            {initial}
          </span>
        )}
        <div className="flex flex-wrap gap-2">
          <Button icon={ImageUp} disabled={busy} onClick={() => input.current?.click()}>
            {photo.url ? p.change : p.add}
          </Button>
          {photo.url && (
            <Button
              variant="ghost"
              icon={Trash2}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.call("cloud.photo_clear");
                  photo.refresh();
                })
              }
            >
              {p.remove}
            </Button>
          )}
          <input
            ref={input}
            type="file"
            accept={LOGO_ACCEPT}
            aria-label={p.photo}
            className="hidden"
            onChange={pick}
          />
        </div>
      </div>
      <form
        className="flex items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div className="min-w-0 flex-1">
          <TextField
            label={p.name}
            autoComplete="name"
            maxLength={60}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setSaved(false);
            }}
          />
        </div>
        <Button type="submit" disabled={busy || name.trim() === (status.name ?? "")}>
          {p.save}
        </Button>
      </form>
      {saved && (
        <p role="status" className="text-ok text-sm">
          {p.saved}
        </p>
      )}
      {problem && (
        <Callout tone="danger" title={p.failed}>
          {problem}
        </Callout>
      )}
    </div>
  );
}
