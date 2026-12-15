// The owner's Claude Code plugins and who uses each (spec 41), read when
// shown and kept up to date by what `plugins.share` and `plugins.everyone`
// answer.

import { useCallback } from "react";
import type { BotId, Plugin, PluginList } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { attempt } from "../../ui/toast";

export function usePlugins(
  failed: string,
  /** When every plugin could not go to every agent, or come back. */
  allFailed: string,
): {
  /** `null` until read, and while a read that failed left nothing to show. */
  plugins: Plugin[] | null;
  /** Why the plugins could not be read. */
  error: unknown | null;
  retry(): Promise<void>;
  /** Every plugin for every agent on Claude Code. */
  everyone: boolean;
  share(name: string, botIds: BotId[]): Promise<unknown>;
  /** One plugin (with its name) or all of them for every agent, or not. */
  forEveryone(name: string | undefined, on: boolean): Promise<unknown>;
} {
  const api = useApi();
  // A Botloft from before plugins has none to show.
  const read = useRead(() => api.call("plugins.list"), [api], {
    none: noneOn<PluginList>({ plugins: [], everyone: false }),
  });
  const { value: list, set: setList } = read;
  const share = useCallback(
    (name: string, botIds: BotId[]) =>
      attempt(failed, async () => {
        const plugin = await api.call("plugins.share", { name, botIds });
        setList(
          (all) =>
            all && {
              ...all,
              plugins: all.plugins.map((have) => (have.name === plugin.name ? plugin : have)),
            },
        );
      }),
    [api, failed, setList],
  );
  const forEveryone = useCallback(
    (name: string | undefined, on: boolean) =>
      attempt(name === undefined ? allFailed : failed, async () => {
        setList(await api.call("plugins.everyone", name === undefined ? { on } : { name, on }));
      }),
    [api, failed, allFailed, setList],
  );
  return {
    plugins: list?.plugins ?? null,
    error: read.error,
    retry: read.retry,
    everyone: list?.everyone === true,
    share,
    forEveryone,
  };
}
