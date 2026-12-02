// Where an agent's own links are listed (its details, the Permissions page,
// spec 10.4): the whole crews' links are on the Connections page, one click
// away.

import { Waypoints } from "lucide-react";
import { useT } from "../../i18n";
import type { CrewId } from "../../lib/protocol.gen";
import { Button } from "../../ui/Button";
import { useOpenLinks } from "./focus";

export function LinksElsewhere({ crewId }: { crewId?: CrewId }) {
  const words = useT().links;
  const open = useOpenLinks();
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <p className="text-muted text-xs leading-relaxed">{words.elsewhere}</p>
      <Button variant="ghost" size="sm" icon={Waypoints} onClick={() => open(crewId)}>
        {words.openPage}
      </Button>
    </div>
  );
}
