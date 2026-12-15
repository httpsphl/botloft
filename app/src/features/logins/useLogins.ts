// The shared site logins (spec 35), read when shown and kept current by
// `logins.changed`, with what the last window to close found.

import { useEffect, useState } from "react";
import type { LoginList } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";

const NONE: LoginList = { logins: [], window: null };

export interface Closed {
  site: string;
  found: boolean;
}

/** `list` is `null` until read; a Botloft from before logins has none. */
export function useLogins(): {
  list: LoginList | null;
  closed: Closed | null;
  /** Why the logins could not be read. */
  error: unknown | null;
  retry(): Promise<void>;
} {
  const api = useApi();
  const read = useRead(() => api.call("logins.list"), [api], { none: noneOn(NONE) });
  const { set: setList } = read;
  const [closed, setClosed] = useState<Closed | null>(null);
  useEffect(() => {
    const stop = api.subscribe((event) => {
      if (event.name !== "logins.changed") {
        return;
      }
      setList(event.params.list);
      const { closed, found } = event.params;
      if (closed !== null) {
        setClosed({ site: closed, found: found === true });
      } else if (event.params.list.window !== null) {
        setClosed(null);
      }
    });
    return stop;
  }, [api, setList]);
  return { list: read.value, closed, error: read.error, retry: read.retry };
}
