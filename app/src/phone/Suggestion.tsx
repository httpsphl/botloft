// One suggestion at a time on the Home (spec 28.7), never a stack: put the
// page on the Home Screen first (an iPhone gives notices only there), then
// turn notices on, then set a PIN.

import { useT } from "../i18n";
import { Callout } from "../ui/Callout";
import { Notices, useNotices } from "./NoticesControl";
import { type LockApi, PinNudge } from "./PinSettings";
import type { PhoneApi } from "./phoneApi";
import { needsHomeScreen } from "./screen";

export function Suggestion({
  api,
  lock,
  openMore,
}: {
  api: PhoneApi;
  lock: LockApi | undefined;
  /** Where the PIN is set. */
  openMore(): void;
}) {
  const t = useT().phone;
  const notices = useNotices(api);
  if (needsHomeScreen()) {
    return <Callout tone="info" title={t.settings.install} />;
  }
  if (notices.state === "off") {
    return <Notices api={api} notices={notices} invite />;
  }
  if (notices.state === null) {
    return null;
  }
  return lock ? <PinNudge lock={lock} open={openMore} /> : null;
}
