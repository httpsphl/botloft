// The copy of an agent that goes to the cloud (spec 54.5), as the owner is
// choosing it: read again with each choice, so that what is sent is what is
// on the screen.

import { useCallback, useEffect, useRef, useState } from "react";
import type { BotId, TaskCopyPreview } from "../../../lib/protocol.gen";
import { useApi } from "../../../store/context";

export interface CopyState {
  copy: TaskCopyPreview | null;
  error: unknown;
  /** A choice is on its way. */
  reading: boolean;
  choose(change: { memory?: string[]; files?: string[] }): void;
  /** Reads the same choices again. */
  reload(): Promise<void>;
  /** Sends what is on the screen, unless it is there already. */
  send(): Promise<void>;
}

export function useCloudCopy(botId: BotId, active: boolean): CopyState {
  const api = useApi();
  const [copy, setCopy] = useState<TaskCopyPreview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reading, setReading] = useState(false);
  const chosen = useRef<{ memory?: string[]; files?: string[] }>({});
  const latest = useRef(0);

  const reload = useCallback(async () => {
    latest.current += 1;
    const mine = latest.current;
    setReading(true);
    try {
      const found = await api.call("cloudTasks.preview", { botId, ...chosen.current });
      if (mine === latest.current) {
        setCopy(found);
        setError(null);
      }
    } catch (failure) {
      if (mine === latest.current) {
        setError(failure);
      }
    } finally {
      if (mine === latest.current) {
        setReading(false);
      }
    }
  }, [api, botId]);

  useEffect(() => {
    if (active) {
      chosen.current = {};
      setCopy(null);
      void reload();
    }
  }, [active, reload]);

  return {
    copy,
    error,
    reading,
    choose: (change) => {
      chosen.current = { ...chosen.current, ...change };
      void reload();
    },
    reload,
    send: async () => {
      if (copy && !copy.upToDate) {
        await api.call("cloudTasks.send", {
          botId,
          memory: copy.memory,
          files: copy.files.flatMap((file) => file.source ?? []),
          fingerprint: copy.fingerprint,
        });
      }
    },
  };
}
