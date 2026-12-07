// Notices on this phone (spec 28.8): an invitation on the Home while they
// are off, and the whole control on the More tab.

import { useEffect, useState } from "react";
import { useT } from "../i18n";
import type { NoticeState } from "./notices";
import { PhoneButton } from "./parts";
import type { PhoneApi } from "./phoneApi";

/** Where this phone's notices stand, and a way to change them. */
export function useNotices(api: PhoneApi) {
  const [state, setState] = useState<NoticeState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    void api.noticeState().then((now) => live && setState(now));
    return () => {
      live = false;
    };
  }, [api]);
  const change = async (work: () => Promise<NoticeState>) => {
    setBusy(true);
    setState(await work());
    setBusy(false);
  };
  return { state, busy, change };
}

export type NoticesHere = ReturnType<typeof useNotices>;

export function Notices({
  api,
  notices,
  invite = false,
}: {
  api: PhoneApi;
  notices: NoticesHere;
  invite?: boolean;
}) {
  const n = useT().phone.settings.notices;
  const { state, busy, change } = notices;
  // The Home Screen has its own words, and nothing else is for the Home.
  if (state === null || state === "home-screen" || (invite && state !== "off")) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      {!invite && state === "on" && <p className="text-ink-soft text-sm">{n.on}</p>}
      {!invite && state === "off" && <p className="text-ink-soft text-sm">{n.off}</p>}
      {state === "blocked" && <p className="text-ink-soft text-sm">{n.blocked}</p>}
      {state === "unsupported" && <p className="text-muted text-sm">{n.unsupported}</p>}
      {state === "off" && (
        <PhoneButton
          look={invite ? "quiet" : "primary"}
          disabled={busy}
          onClick={() => change(api.turnOnNotices)}
          className="flex-none"
        >
          {n.turnOn}
        </PhoneButton>
      )}
      {!invite && state === "on" && (
        <PhoneButton
          disabled={busy}
          onClick={() => change(api.turnOffNotices)}
          className="flex-none"
        >
          {n.turnOff}
        </PhoneButton>
      )}
    </div>
  );
}
