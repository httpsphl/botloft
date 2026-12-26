// Settings, "About": whose the engines' names and logos are, that Botloft is
// from none of them, and where to write to have one changed or taken out.

import { ExternalLink } from "lucide-react";
import { useT } from "../../i18n";
import { useHost } from "../../store/context";
import { Button } from "../../ui/Button";
import { attempt } from "../../ui/toast";
import { Section } from "../account/settingsParts";

/** Where the site's own policy sends people too (site/, spec 39). */
export const WRITE_TO_US = "https://github.com/httpsphl/botloft/issues";

export function EngineMarks() {
  const e = useT().engines;
  const host = useHost();
  return (
    <Section title={e.marks.title}>
      <p className="text-ink-soft text-sm leading-relaxed">{e.marks.body}</p>
      <p className="text-ink-soft text-sm leading-relaxed">{e.marks.contact}</p>
      <div>
        <Button
          icon={ExternalLink}
          onClick={() => attempt(e.setup.openFailed, () => host.openUrl(WRITE_TO_US))}
        >
          {e.marks.write}
        </Button>
      </div>
    </Section>
  );
}
