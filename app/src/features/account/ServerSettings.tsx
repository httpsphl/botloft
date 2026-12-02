// Settings, "Server and devices" (spec 15.1, 42.6): where the agents run,
// the devices that reach them and, on a server, its limits.

import { useApp } from "../../store/context";
import { LimitsSettings } from "../server/LimitsSettings";
import { WhereSettings } from "../server/WhereSettings";

export function ServerSettings() {
  const onServer = useApp((state) => state.system?.server ?? false);
  return (
    <>
      <WhereSettings />
      {onServer && <LimitsSettings />}
    </>
  );
}
