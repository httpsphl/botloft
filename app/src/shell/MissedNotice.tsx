import { useT } from "../i18n";
import { useApp } from "../store/context";
import { Button } from "../ui/Button";
import { Callout } from "../ui/Callout";
import { Details } from "../ui/Details";

/**
 * Above the content when part of the first read failed (spec 15.1): what
 * shows may be incomplete. Which reads failed, raw, are under Details.
 */
export function MissedNotice() {
  const t = useT();
  const missed = Object.entries(useApp((state) => state.missed));
  const reload = useApp((state) => state.reload);
  if (missed.length === 0) {
    return null;
  }
  return (
    <div className="border-line border-b p-3">
      <Callout
        tone="warn"
        title={t.shell.missed.title}
        action={
          <Button size="sm" onClick={reload}>
            {t.common.tryAgain}
          </Button>
        }
      >
        {t.shell.missed.body}
        <Details>{missed.map(([method, text]) => `${method}: ${text}`).join("\n")}</Details>
      </Callout>
    </div>
  );
}
