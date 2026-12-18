// The last resort when the whole window broke (spec 15.3): drawn with no
// provider, no title bar of the app and no mascot, since any of them may be
// what broke. Its own slim bar still moves and closes the window, which has
// no frame of its own.

import { Minus, RefreshCw, Send, X } from "lucide-react";
import { useState } from "react";
import type { Connect } from "../features/onboarding/steps";
import { useT } from "../i18n";
import type { Host } from "../lib/host";
import { Button } from "../ui/Button";
import { CrashDetails } from "../ui/CrashDetails";
import { page } from "../ui/crash";
import { useTakeFocus } from "../ui/takeFocus";
import { CrashReport } from "./CrashReport";
import { beforeClose } from "./closing";

interface Props {
  error: unknown;
  /** Missing when the app could not even reach its host. */
  host?: Host | undefined;
  /** Draws the app again; missing when it never started. Unlike Reload, it keeps the drafts. */
  retry?: (() => void) | undefined;
  /**
   * The way the app reaches its service. With a host, it lets the screen send
   * a report (spec 52.4); without either, there is no button for it.
   */
  connect?: Connect | undefined;
}

export function CrashScreen({ error, host, retry, connect }: Props) {
  const t = useT();
  const [reporting, setReporting] = useState(false);
  const block = useTakeFocus<HTMLDivElement>();
  const control = "grid h-9 w-11 place-items-center text-ink-soft";
  // Closing keeps the owner's choice to stop the agents (closing.ts), whose
  // hook went with the app.
  const close = async (shown: Host) => {
    if ((await beforeClose(shown)) === "close") {
      await shown.window.close().catch(() => {});
    }
  };
  return (
    <div className="flex h-full flex-col bg-panel text-ink">
      <header
        data-tauri-drag-region
        className="flex h-9 shrink-0 items-center border-line border-b"
      >
        <span data-tauri-drag-region className="flex-1 pl-3 font-semibold text-sm tracking-tight">
          Botloft
        </span>
        {host && (
          <div className="flex self-stretch">
            <button
              type="button"
              aria-label={t.shell.window.minimize}
              onClick={() => void host.window.minimize().catch(() => {})}
              className={`${control} hover:bg-sunken`}
            >
              <Minus aria-hidden size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              aria-label={t.shell.window.close}
              onClick={() => void close(host)}
              className={`${control} hover:bg-close hover:text-white`}
            >
              <X aria-hidden size={16} strokeWidth={1.5} />
            </button>
          </div>
        )}
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-8">
        <div className="m-auto w-full max-w-lg">
          <div ref={block} role="alert">
            <h1 className="font-semibold text-xl tracking-tight">{t.shell.crash.title}</h1>
            <p className="mt-2 text-ink-soft">{t.shell.crash.body}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              {retry ? (
                <>
                  <Button variant="primary" icon={RefreshCw} onClick={retry}>
                    {t.common.tryAgain}
                  </Button>
                  <Button onClick={() => page.reload()}>{t.shell.crash.reload}</Button>
                </>
              ) : (
                <Button variant="primary" icon={RefreshCw} onClick={() => page.reload()}>
                  {t.shell.crash.reload}
                </Button>
              )}
              {host && connect && !reporting && (
                <Button icon={Send} onClick={() => setReporting(true)}>
                  {t.support.sendReport}
                </Button>
              )}
            </div>
            <CrashDetails error={error} />
          </div>
          {/* Outside the alert: a screen reader would read it all again at each key. */}
          {host && connect && reporting && <CrashReport host={host} connect={connect} />}
        </div>
      </main>
    </div>
  );
}
