// The More tab (spec 28.7): this phone's name, its notices, the PIN, and
// leaving.

import { useState } from "react";
import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import { Notices, useNotices } from "./NoticesControl";
import { type LockApi, PinSettings } from "./PinSettings";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";
import { needsHomeScreen } from "./screen";
import { ConfirmSheet } from "./shell/ConfirmSheet";

export function MoreTab({
  api,
  name,
  lock,
}: {
  api: PhoneApi;
  name: string;
  lock: LockApi | undefined;
}) {
  const t = useT().phone;
  const notices = useNotices(api);
  const [leaving, setLeaving] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="phone-this" className="flex flex-col gap-3">
        <h2 id="phone-this" className="font-semibold text-lg">
          {t.settings.title}
        </h2>
        <p className="text-ink-soft">
          <span className="text-muted">{t.settings.name}: </span>
          {name}
        </p>
        {needsHomeScreen() && <Callout tone="info" title={t.settings.install} />}
        <p className="text-ink-soft text-sm">{t.chats.reach}</p>
        <Notices api={api} notices={notices} />
      </section>
      {lock && <PinSettings lock={lock} />}
      <PhoneButton look="danger" onClick={() => setLeaving(true)} className="flex-none">
        {t.settings.disconnect}
      </PhoneButton>
      {leaving && (
        <ConfirmSheet
          title={t.settings.disconnectTitle}
          confirmLabel={t.settings.disconnect}
          onConfirm={() => api.disconnect()}
          onClose={() => setLeaving(false)}
        >
          {t.settings.disconnectText}
        </ConfirmSheet>
      )}
    </div>
  );
}
