// What Antigravity or Codex offers (spec 53.8): as last read, which Botloft
// tells with everything else, and asked for again while a list is open.

import { useEffect, useMemo, useState } from "react";
import { type EngineModel, engineModels, listOf, type OtherEngine } from "../../lib/engineModels";
import { useApi, useApp } from "../../store/context";

/** `models` is `null` until there was one reading; `failed` when it did not work. */
export function useEngineModels(
  engine: OtherEngine,
  open: boolean,
): { models: EngineModel[] | null; failed: boolean } {
  const api = useApi();
  const list = useApp((state) => listOf(state.models, engine));
  const putList = useApp((state) => state.putEngineModels);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) {
      return;
    }
    let live = true;
    setFailed(false);
    // It takes a few seconds when Botloft reads it again.
    api.call("agents.models", { agent: engine }).then(
      (models) => putList(engine, models),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [api, engine, open, putList]);
  return { models: useMemo(() => list && engineModels(list), [list]), failed };
}
