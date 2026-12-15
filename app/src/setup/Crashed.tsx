// What the setup window shows when it broke while drawn (spec 15.7): one
// line, Reload and Close. Nothing of its own pieces, since any of them may
// be what broke. While the installer still runs behind it, neither: Reload
// would offer to install again and Close would end the window halfway, so
// it only says to wait, and the buttons come when the installer ends.

import { useEffect } from "react";
import { useT } from "../i18n";
import { page } from "../ui/crash";
import type { SetupHost } from "./host";
import { useInstalling } from "./installing";

export function Crashed({ host }: { host: SetupHost }) {
  const t = useT();
  const busy = useInstalling();
  // The window waits hidden for its first page: this one counts.
  useEffect(() => {
    host.show();
  }, [host]);
  const button = "h-9 rounded-lg px-4 font-medium text-sm";
  return (
    <main
      role="alert"
      data-tauri-drag-region
      className="flex h-screen flex-col items-center justify-center gap-3 bg-canvas px-10 text-center text-ink"
    >
      <p className="font-semibold text-lg">{t.setup.crash.title}</p>
      {busy ? (
        <p className="text-ink-soft text-sm">{t.setup.crash.installing}</p>
      ) : (
        <>
          <p className="text-ink-soft text-sm">{t.setup.crash.body}</p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => page.reload()}
              className={`${button} bg-ink text-canvas`}
            >
              {t.setup.crash.reload}
            </button>
            <button
              type="button"
              onClick={() => host.close()}
              className={`${button} border border-line-strong`}
            >
              {t.common.close}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
