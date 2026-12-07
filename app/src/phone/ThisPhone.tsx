// The small screen about this phone (spec 28.7): its name, notices, the PIN,
// and leaving.

import { useState } from "react";
import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import { Confirm } from "../ui/Confirm";
import { Notices } from "./NoticesControl";
import { type LockApi, PinSettings } from "./PinSettings";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { needsHomeScreen, Shell } from "./screen";

export function ThisPhone({
  api,
  name,
  lock,
  back,
}: {
  api: PhoneApi;
  name: string;
  lock: LockApi | undefined;
  back(): void;
}) {
  const t = useT().phone;
  const [leaving, setLeaving] = useState(false);
  return (
    <Shell>
      <header className="flex items-center gap-3 py-2">
        <PhoneButton onClick={back} className="flex-none">
          {t.settings.back}
        </PhoneButton>
        <h1 className="font-semibold text-xl">{t.settings.title}</h1>
      </header>
      <p className="text-ink-soft">
        <span className="text-muted">{t.settings.name}: </span>
        {name}
      </p>
      {needsHomeScreen() && <Callout tone="info" title={t.settings.install} />}
      <p className="text-ink-soft text-sm">{t.chats.reach}</p>
      <Notices api={api} />
      {lock && <PinSettings lock={lock} />}
      <PhoneButton look="danger" onClick={() => setLeaving(true)} className="flex-none">
        {t.settings.disconnect}
      </PhoneButton>
      {leaving && (
        <Confirm
          title={t.settings.disconnectTitle}
          confirmLabel={t.settings.disconnect}
          onConfirm={() => api.disconnect()}
          onClose={() => setLeaving(false)}
        >
          {t.settings.disconnectText}
        </Confirm>
      )}
    </Shell>
  );
}
