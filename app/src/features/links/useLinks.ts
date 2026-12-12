// The links between crews and agents (spec 10.4): read when the page opens,
// then every `links.changed`, which also brings the owner's "always" in a
// chat. Changing one goes through `links.set`, as the chat's answer does.

import { useCallback, useEffect } from "react";
import { useT } from "../../i18n";
import type { CrewLink, LinkEnd } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { attempt } from "../../ui/toast";
import type { Kinds } from "./graph";

export interface Links {
  /** `null` until read. */
  links: CrewLink[] | null;
  /** Why the links could not be read. */
  error: unknown | null;
  retry(): Promise<void>;
  /** Lets `from` do just `kinds` with `to`; nothing takes the link away. */
  set(from: LinkEnd, to: LinkEnd, kinds: Kinds): Promise<boolean>;
}

export function useLinks(): Links {
  const api = useApi();
  const words = useT().links;
  // A Botloft from before links has none to show.
  const read = useRead(() => api.call("links.list"), [api], { none: noneOn<CrewLink[]>([]) });
  const { set: setLinks } = read;
  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "links.changed") {
          setLinks(event.params);
        }
      }),
    [api, setLinks],
  );
  const set = useCallback(
    (from: LinkEnd, to: LinkEnd, kinds: Kinds) =>
      attempt(words.failed, async () => {
        // A file link reads too; not reading, it cannot change them.
        const read = kinds.read || kinds.edit;
        setLinks(await api.call("links.set", { from, to, ...kinds, read }));
      }),
    [api, words.failed, setLinks],
  );
  return { links: read.value, error: read.error, retry: read.retry, set };
}
