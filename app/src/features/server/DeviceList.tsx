// The devices that reach these agents with a key of their own (spec 42.6),
// kept current by `devices.changed`, each one removable.

import { useEffect, useState } from "react";
import { useT } from "../../i18n";
import { errorText } from "../../lib/api";
import { when } from "../../lib/format";
import type { Device } from "../../lib/protocol.gen";
import { noneOn } from "../../lib/rpcErrors";
import { useRead } from "../../lib/useRead";
import { useApi } from "../../store/context";
import { Button } from "../../ui/Button";
import { Callout } from "../../ui/Callout";
import { Confirm } from "../../ui/Confirm";
import { LoadError } from "../../ui/LoadError";

/**
 * `always` on a server or from another computer; elsewhere the list shows
 * only once a device was paired, so a computer that never had one stays
 * plain.
 */
export function DeviceList({ always }: { always: boolean }) {
  const d = useT().server.devices;
  const api = useApi();
  const {
    value: devices,
    error,
    retry,
    set,
  } = useRead(async () => (await api.call("devices.list")).devices, [], {
    none: noneOn<Device[]>([]),
  });
  const [leaving, setLeaving] = useState<Device | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const connection = api.connection();
  const own = connection.kind === "open" ? connection.deviceId : undefined;

  useEffect(
    () =>
      api.subscribe((event) => {
        if (event.name === "devices.changed") {
          set(event.params.devices);
        }
      }),
    [api, set],
  );

  const remove = async (device: Device) => {
    setProblem(null);
    try {
      set((await api.call("devices.revoke", { deviceId: device.id })).devices);
    } catch (failure) {
      setProblem(errorText(failure));
    }
  };

  if (!devices) {
    return error === null ? null : <LoadError title={d.loadFailed} error={error} onRetry={retry} />;
  }
  if (devices.length === 0 && !always) {
    return null;
  }
  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-medium text-sm">{d.title}</h4>
      <p className="text-muted text-xs">{d.hint}</p>
      {devices.length === 0 ? (
        <p className="text-muted text-sm">{d.none}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line rounded-md border border-line">
          {devices.map((device) => (
            <li key={device.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate font-medium text-sm">
                  {device.id === own ? `${device.name} (${d.thisOne})` : device.name}
                </p>
                <p className="text-muted text-xs">
                  {device.lastSeenAt !== undefined ? d.seen(when(device.lastSeenAt)) : d.never}
                </p>
              </div>
              <Button variant="ghost" onClick={() => setLeaving(device)}>
                {d.remove}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {problem && (
        <Callout tone="danger" title={d.failed}>
          {problem}
        </Callout>
      )}
      {leaving && (
        <Confirm
          title={d.removeTitle(leaving.name)}
          confirmLabel={d.remove}
          onConfirm={() => remove(leaving)}
          onClose={() => setLeaving(null)}
        >
          {d.removeText}
        </Confirm>
      )}
    </div>
  );
}
