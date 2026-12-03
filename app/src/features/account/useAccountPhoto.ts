// The account's picture as this computer keeps it (spec 47.6), for the rail
// and Settings: read once, and again when the daemon says the profile
// changed.

import { useCallback, useEffect, useState } from "react";
import { useApi } from "../../store/context";

export function useAccountPhoto(): { url: string | null; refresh(): void } {
  const api = useApi();
  const [url, setUrl] = useState<string | null>(null);

  const refresh = useCallback(() => {
    api
      .call("cloud.photo")
      .then((photo) => setUrl(photo.url ?? null))
      // An older daemon, or no cloud: the initial stays.
      .catch(() => setUrl(null));
  }, [api]);

  useEffect(() => {
    refresh();
    return api.subscribe((event) => {
      if (event.name === "cloud.profile" || event.name === "cloud.signed_in") {
        refresh();
      }
    });
  }, [api, refresh]);

  return { url, refresh };
}
