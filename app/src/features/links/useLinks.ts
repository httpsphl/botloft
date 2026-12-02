// The links between crews and agents (spec 10.4): read when the page opens,
// then every `links.changed`, which also brings the owner's "always" in a
// chat. Changing one goes through `links.set`, as the chat's answer does.

import { useCallback, useEffect, useState } from "react";
import { useT } from "../../i18n";
import type { CrewLink, LinkEnd } from "../../lib/protocol.gen";
import { useApi } from "../../store/context";
import { attempt } from "../../ui/toast";
import type { Kinds } from "./graph";

export interface Links {
  /** `null` until read. */
  links: CrewLink[] | null;
  /** Lets `from` do just `kinds` with `to`; nothing takes the link away. */
  set(from: LinkEnd, to: LinkEnd, kinds: Kinds): Promise<boolean>;
}

export function useLinks(): Links {
  const api = useApi();
  const words = useT().links;
  const [links, setLinks] = useState<CrewLink[] | null>(null);
  useEffect(() => {
    let alive = true;
    api.call("links.list").then(
      (listed) => alive && setLinks(listed),
      // An older daemon has no links: nothing to show.
      () => alive && setLinks((current) => current ?? []),
    );
    const stop = api.subscribe((event) => {
      if (event.name === "links.changed") {
        setLinks(event.params);
      }
    });
    return () => {
      alive = false;
      stop();
    };
  }, [api]);
  const set = useCallback(
    (from: LinkEnd, to: LinkEnd, kinds: Kinds) =>
      attempt(words.failed, async () => {
        // A file link reads too; not reading, it cannot change them.
        const read = kinds.read || kinds.edit;
        setLinks(await api.call("links.set", { from, to, ...kinds, read }));
      }),
    [api, words.failed],
  );
  return { links, set };
}

export function crewEnd(crewId: string): LinkEnd {
  return { kind: "crew", crewId };
}
