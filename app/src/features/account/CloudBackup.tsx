// Settings, "Backup": the copies in the cloud (spec 27, 47.5): they go up by
// themselves, one can be sent now, and any can come back. They need the
// account and its key, which are in "Account".

import { useState } from "react";
import { useT } from "../../i18n";
import { Button } from "../../ui/Button";
import { LoadError } from "../../ui/LoadError";
import { CloudCopies } from "./CloudCopies";
import { CloudSync } from "./CloudSync";
import { Section } from "./settingsParts";
import { useCloud } from "./useCloud";

export function CloudBackup({ goToAccount }: { goToAccount(): void }) {
  const s = useT().settings;
  const c = useT().account.cloud;
  const k = c.key;
  const { status, refresh, error } = useCloud();
  const [version, setVersion] = useState(0);
  if (!status && error !== null) {
    return (
      <Section title={s.copiesTitle}>
        <LoadError title={c.loadFailed} error={error} onRetry={refresh} />
      </Section>
    );
  }
  // No cloud set up in this Botloft: the Account page says so.
  if (!status?.url) {
    return null;
  }
  return (
    <Section title={s.copiesTitle}>
      {status.signedIn ? (
        <>
          {status.key === "missing" ? (
            <>
              <p className="text-ink-soft text-sm leading-relaxed">{k.missing}</p>
              <Button className="self-start" onClick={goToAccount}>
                {s.goToAccount}
              </Button>
            </>
          ) : (
            <CloudSync
              onSent={() => {
                setVersion((current) => current + 1);
                void refresh();
              }}
            />
          )}
          <CloudCopies version={version} onChanged={refresh} />
        </>
      ) : (
        <>
          <p className="text-ink-soft text-sm">{s.backupNeedsAccount}</p>
          <Button className="self-start" onClick={goToAccount}>
            {s.goToAccount}
          </Button>
        </>
      )}
    </Section>
  );
}
