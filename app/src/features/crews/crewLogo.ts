// A crew's logo as a data URL (spec 43). The crew says only when its logo
// last changed; the picture comes from `crews.logo` once per change and is
// shared by every mark on screen. The CSP allows `data:` images only.

import { useEffect, useState } from "react";
import type { BotloftApi } from "../../lib/api";
import { useApi } from "../../store/context";
import { dataUrl } from "../chat/images";
import type { MarkedCrew } from "./markStyle";

const CACHE_MAX = 200;
const urls = new Map<string, string>();
const reading = new Map<string, Promise<string | null>>();

/** The key of the crew's current logo, `null` while it has none. */
export function logoKey(crew: Pick<MarkedCrew, "id" | "logo">): string | null {
  return crew.logo ? `${crew.id}:${crew.logo.updatedAt}` : null;
}

function remember(key: string, url: string): void {
  urls.delete(key);
  urls.set(key, url);
  while (urls.size > CACHE_MAX) {
    const oldest = urls.keys().next().value;
    if (oldest === undefined) {
      break;
    }
    urls.delete(oldest);
  }
}

function read(api: BotloftApi, crewId: MarkedCrew["id"], key: string): Promise<string | null> {
  const known = reading.get(key);
  if (known) {
    return known;
  }
  const loading = api.call("crews.logo", { crewId }).then(
    (image) => {
      reading.delete(key);
      if (!image) {
        return null;
      }
      const url = dataUrl(image.mediaType, image.data);
      remember(key, url);
      return url;
    },
    () => {
      reading.delete(key);
      return null;
    },
  );
  reading.set(key, loading);
  return loading;
}

/** The crew's logo as a data URL; `null` while it has none or it loads. */
export function useCrewLogo(crew: Pick<MarkedCrew, "id" | "logo"> | undefined): string | null {
  const api = useApi();
  const crewId = crew?.id;
  const key = crew ? logoKey(crew) : null;
  const [loaded, setLoaded] = useState<{ key: string; url: string | null } | null>(null);
  const known = key ? (urls.get(key) ?? null) : null;

  useEffect(() => {
    if (!crewId || !key || urls.has(key)) {
      return;
    }
    let alive = true;
    void read(api, crewId, key).then((url) => {
      if (alive) {
        setLoaded({ key, url });
      }
    });
    return () => {
      alive = false;
    };
  }, [api, crewId, key]);

  if (!key) {
    return null;
  }
  return known ?? (loaded?.key === key ? loaded.url : null);
}
