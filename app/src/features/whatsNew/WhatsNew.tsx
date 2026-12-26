// The news of an update, by themselves the first time the new version opens
// (spec 15.8), and again from Settings > About.

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { compareVersions, unseenNews, type Version, versionsUpTo } from "./releases";
import { markVersionSeen, seenVersion } from "./seenVersion";
import { WhatsNewDialog } from "./WhatsNewDialog";

/**
 * Tells what the owner has not heard of yet. `fresh`: Botloft is new to
 * them, with no agent yet, so nothing in it is news.
 */
export function WhatsNew({ fresh = false }: { fresh?: boolean }) {
  const now = useHost().appVersion;
  const [versions, setVersions] = useState<Version[]>([]);
  useEffect(() => {
    if (now === null) {
      return;
    }
    const seen = seenVersion();
    const unseen = fresh ? [] : unseenNews(now, seen);
    setVersions(unseen);
    // An older version opened again does not bring the news back later.
    if (unseen.length === 0 && (seen === null || compareVersions(seen, now) < 0)) {
      markVersionSeen(now);
    }
  }, [now, fresh]);
  if (now === null || versions.length === 0) {
    return null;
  }
  const close = () => {
    // Only now: a window closed on them, or a restart, shows them again.
    markVersionSeen(now);
    setVersions([]);
  };
  return <WhatsNewDialog versions={versions} onClose={close} />;
}

/** Settings > About: the news of this version, with the earlier ones folded. */
export function WhatsNewButton() {
  const w = useT().whatsNew;
  const now = useHost().appVersion;
  const [open, setOpen] = useState(false);
  const [newest, ...earlier] = versionsUpTo(now);
  if (!newest) {
    return null;
  }
  return (
    <>
      <Button icon={Sparkles} onClick={() => setOpen(true)}>
        {w.open}
      </Button>
      {open && (
        <WhatsNewDialog versions={[newest]} earlier={earlier} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
