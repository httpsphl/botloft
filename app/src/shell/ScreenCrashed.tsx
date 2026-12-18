// What a page or the whole area under the title bar shows when it broke
// while drawn (spec 15.3): the title bar stays, with the list and the rail
// when only the page broke, and the owner can try again or reload the
// window.

import { CircleAlert, RefreshCw } from "lucide-react";
import { ReportButton } from "../features/support/ReportButton";
import { useT } from "../i18n";
import { Button } from "../ui/Button";
import { CrashDetails } from "../ui/CrashDetails";
import { page } from "../ui/crash";
import type { Crash } from "../ui/ErrorBoundary";
import { useTakeFocus } from "../ui/takeFocus";

/** `area`: the whole area under the title bar broke, the list and the rail with it. */
export function ScreenCrashed({ crash, area = false }: { crash: Crash; area?: boolean }) {
  const t = useT();
  const block = useTakeFocus<HTMLDivElement>();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-panel p-8">
      <div
        ref={block}
        role="alert"
        className="m-auto flex w-full max-w-md flex-col items-center text-center"
      >
        <CircleAlert aria-hidden size={22} className="text-danger" />
        <p className="mt-3 font-semibold">{t.shell.crash.screen}</p>
        <p className="mt-1 text-ink-soft text-sm">
          {area ? t.shell.crash.areaBody : t.shell.crash.screenBody}
        </p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="primary" icon={RefreshCw} onClick={crash.retry}>
            {t.common.tryAgain}
          </Button>
          <Button onClick={() => page.reload()}>{t.shell.crash.reload}</Button>
          <ReportButton />
        </div>
        <div className="self-stretch text-left [&_summary]:text-center">
          <CrashDetails error={crash.error} />
        </div>
      </div>
    </div>
  );
}

/** For the boundary of a page. */
export const screenFallback = (crash: Crash) => <ScreenCrashed crash={crash} />;

/** For the boundary of the whole area under the title bar. */
export const areaFallback = (crash: Crash) => <ScreenCrashed crash={crash} area />;

/** For a small piece that can just go missing, like one in the title bar. */
export const hideOnCrash = () => null;
