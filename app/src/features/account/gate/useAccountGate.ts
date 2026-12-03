// Whether the account gate stands in front of Botloft (spec 47.7): on this
// computer's own Botloft with a cloud set up and no account, until the
// owner signs in; then through the steps that bring the key and the agents,
// for that sign-in only. A computer already in the account at the start
// never sees it, and a server (spec 42) never does.

import { useEffect, useState } from "react";
import { useServer } from "../../../shell/server";
import { useCloud } from "../useCloud";

export type GatePhase = "open" | "signin" | "setup";

export function useAccountGate() {
  const remote = useServer() !== null;
  const cloud = useCloud();
  const { status } = cloud;
  const [phase, setPhase] = useState<GatePhase | null>(null);

  useEffect(() => {
    if (!status) {
      return;
    }
    const wanted = !remote && status.url !== "";
    setPhase((now) => {
      if (!wanted) return "open";
      if (!status.signedIn) return "signin";
      // Signed in through the gate: the steps follow.
      return now === "signin" ? "setup" : (now ?? "open");
    });
  }, [status, remote]);

  return { phase, cloud, done: () => setPhase("open") };
}
